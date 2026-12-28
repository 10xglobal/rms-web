import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { CreatePaymentResponse, Paginated, Payment, PaymentDetail, Receipt } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { formatLkr } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { colomboDateOf, formatDisplayDate, parseIsoDateTime } from '../common/time/dates';
import { DocumentsService } from '../documents/documents.service';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { Notifier } from '../notifications/notifier';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { momentRange, ownLeases } from './access';
import { BillingEngine } from './billing-engine';
import type { CreatePaymentDto, PaymentFiltersDto, ReceiptFiltersDto, ReversePaymentDto } from './billing.dto';
import { PAYMENT_INCLUDE, RECEIPT_INCLUDE, toAllocation, toPayment, toReceipt } from './billing.mappers';

const PAYMENT_SORT = {
  paidAt: (d: Prisma.SortOrder) => ({ paidAt: d }),
  amountCents: (d: Prisma.SortOrder) => ({ amount: d }),
  method: (d: Prisma.SortOrder) => ({ method: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  unitNo: (d: Prisma.SortOrder) => ({ lease: { unit: { unitNo: d } } }),
  tenantName: (d: Prisma.SortOrder) => ({ lease: { tenant: { fullName: d } } }),
};

const RECEIPT_SORT = {
  issuedAt: (d: Prisma.SortOrder) => ({ issuedAt: d }),
  number: (d: Prisma.SortOrder) => ({ number: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  amountCents: (d: Prisma.SortOrder) => ({ payment: { amount: d } }),
  method: (d: Prisma.SortOrder) => ({ payment: { method: d } }),
  unitNo: (d: Prisma.SortOrder) => ({ payment: { lease: { unit: { unitNo: d } } } }),
  tenantName: (d: Prisma.SortOrder) => ({ payment: { lease: { tenant: { fullName: d } } } }),
};

const METHOD_LABEL: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
  CARD: 'Card',
  DEPOSIT_ADJUSTMENT: 'Deposit adjustment',
};

@Injectable()
export class PaymentsService implements OnModuleInit {
  constructor(
    private readonly documents: DocumentsService,
    private readonly prisma: PrismaService,
    private readonly engine: BillingEngine,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly notifier: Notifier,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  /** The receipt email carries the same PDF as the receipt download (handover 4.4 step 8). */
  onModuleInit(): void {
    this.dispatcher.registerAttachment('RECEIPT_ISSUED', async (receiptId) => {
      const { bytes, filename } = await this.renderReceipt(await this.receipt(receiptId, null));
      return { filename, contentType: 'application/pdf', content: bytes };
    });
  }

  // Payments ---------------------------------------------------------------

  async list(query: PaymentFiltersDto, user: AuthUser): Promise<Paginated<Payment>> {
    const and: Prisma.PaymentWhereInput[] = [];
    const own = ownLeases(user);
    if (own) and.push({ lease: own });
    if (query.leaseId) and.push({ leaseId: query.leaseId });
    if (query.tenantId) and.push({ lease: { tenantId: query.tenantId } });
    if (query.method) and.push({ method: query.method });
    const range = momentRange(query.from, query.to);
    if (range) and.push({ paidAt: range });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { reference: contains },
          { lease: { unit: { unitNo: contains } } },
          { lease: { tenant: { fullName: contains } } },
          { receipt: { number: contains } },
        ],
      });
    }
    const where: Prisma.PaymentWhereInput = and.length ? { AND: and } : {};
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: PAYMENT_INCLUDE,
        orderBy: orderByFor<Prisma.PaymentOrderByWithRelationInput>(query.sort, PAYMENT_SORT, '-paidAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return toPaginated(rows.map(toPayment), total, window);
  }

  private async detail(db: Db, id: string): Promise<PaymentDetail> {
    const row = await db.payment.findUniqueOrThrow({ where: { id }, include: PAYMENT_INCLUDE });
    const allocations = await db.paymentAllocation.findMany({
      where: { paymentId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return { ...toPayment(row), allocations: allocations.map(toAllocation) };
  }

  async get(id: string, user: AuthUser): Promise<PaymentDetail> {
    const row = await this.prisma.payment.findUnique({ where: { id }, select: { lease: { select: { tenantId: true } } } });
    if (!row) throw Errors.notFound('Payment');
    if (user.role === 'TENANT' && row.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    return this.detail(this.prisma, id);
  }

  /** POST /payments (4.4): allocate, post the ledger credit, issue the receipt, all in one go. */
  async create(body: CreatePaymentDto, user: AuthUser): Promise<CreatePaymentResponse> {
    if (body.allocationMode === 'MANUAL' && !body.allocations?.length) {
      throw Errors.invalid('Choose what this payment covers', { allocations: ['Add at least one allocation'] });
    }
    const now = this.clock.now();
    const paidAt = body.paidAt ? (parseIsoDateTime(body.paidAt) ?? now) : now;
    const today = this.clock.today();
    if (colomboDateOf(paidAt) > today) {
      throw Errors.invalid('The payment date cannot be in the future', { paidAt: ['Choose today or an earlier date'] });
    }
    const { paymentId, receiptId } = await this.prisma.$transaction(async (tx) => {
      const result = await this.engine.recordPayment(
        tx,
        {
          leaseId: body.leaseId,
          amountCents: body.amountCents,
          method: body.method,
          reference: body.reference?.trim() || null,
          paidAt,
          mode: body.allocationMode,
          allocations: body.allocationMode === 'MANUAL' ? body.allocations : undefined,
          recordedById: user.id,
        },
        today,
      );
      await this.audit.record(tx, {
        action: 'PAYMENT',
        entity: 'Payment',
        entityId: result.paymentId,
        after: { amountCents: body.amountCents, method: body.method, leaseId: body.leaseId },
      });
      await this.notifier.receiptIssued(tx, result.paymentId, { date: today, at: now });
      return result;
    });
    this.dispatcher.kick();
    const payment = await this.detail(this.prisma, paymentId);
    const receipt = await this.prisma.receipt.findUniqueOrThrow({ where: { id: receiptId ?? '' }, include: RECEIPT_INCLUDE });
    return { payment, receipt: toReceipt(receipt) };
  }

  /** D15: SA and AC only, reason audited. A bounced cheque backfills the skipped penalties. */
  async reverse(id: string, body: ReversePaymentDto, user: AuthUser): Promise<PaymentDetail> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.payment.findUnique({ where: { id }, select: { status: true, amount: true } });
      await this.engine.reversePayment(tx, id, {
        reason: body.reason,
        reasonType: body.reasonType,
        actor: { id: user.id, name: user.name },
        at: this.clock.now(),
        today: this.clock.today(),
      });
      await this.audit.record(tx, {
        action: 'REVERSE',
        entity: 'Payment',
        entityId: id,
        before: before ? { status: before.status, amount: before.amount.toString() } : undefined,
        after: { status: 'REVERSED', reasonType: body.reasonType, reason: body.reason },
      });
    });
    return this.detail(this.prisma, id);
  }

  // Receipts ---------------------------------------------------------------

  async receipts(query: ReceiptFiltersDto, user: AuthUser): Promise<Paginated<Receipt>> {
    const and: Prisma.ReceiptWhereInput[] = [];
    const own = ownLeases(user);
    if (own) and.push({ payment: { lease: own } });
    if (query.leaseId) and.push({ payment: { leaseId: query.leaseId } });
    if (query.tenantId) and.push({ payment: { lease: { tenantId: query.tenantId } } });
    const range = momentRange(query.from, query.to);
    if (range) and.push({ issuedAt: range });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { number: contains },
          { payment: { lease: { unit: { unitNo: contains } } } },
          { payment: { lease: { tenant: { fullName: contains } } } },
        ],
      });
    }
    const where: Prisma.ReceiptWhereInput = and.length ? { AND: and } : {};
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.receipt.findMany({
        where,
        include: RECEIPT_INCLUDE,
        orderBy: orderByFor<Prisma.ReceiptOrderByWithRelationInput>(query.sort, RECEIPT_SORT, '-issuedAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.receipt.count({ where }),
    ]);
    return toPaginated(rows.map(toReceipt), total, window);
  }

  /** `user` null: an internal caller (the receipt email), no tenant scoping. */
  async receipt(id: string, user: AuthUser | null): Promise<Receipt> {
    const row = await this.prisma.receipt.findUnique({ where: { id }, include: RECEIPT_INCLUDE });
    if (!row) throw Errors.notFound('Receipt');
    if (user?.role === 'TENANT' && row.payment.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    return toReceipt(row);
  }

  async receiptPdf(id: string, user: AuthUser): Promise<{ bytes: Buffer; filename: string }> {
    return this.renderReceipt(await this.receipt(id, user));
  }

  private async renderReceipt(receipt: Receipt): Promise<{ bytes: Buffer; filename: string }> {
    const payment = await this.detail(this.prisma, receipt.paymentId);
    const property = await this.prisma.property.findFirst({ orderBy: { createdAt: 'asc' } });
    const lines = [
      ...(property ? [`${property.name}, ${property.address}`, `${property.contactPhone}  ${property.contactEmail}`, ''] : []),
      ...(receipt.status === 'REVERSED'
        ? [`REVERSED${payment.reversedAt ? ` on ${formatDisplayDate(colomboDateOf(new Date(payment.reversedAt)))}` : ''}: ${payment.reverseReason ?? ''}`, '']
        : []),
      `Received from: ${receipt.tenantName}`,
      `Unit: ${receipt.unitNo}`,
      `Amount: ${formatLkr(receipt.amountCents)}`,
      `Method: ${METHOD_LABEL[receipt.method] ?? receipt.method}${payment.reference ? `, reference ${payment.reference}` : ''}`,
      `Date: ${formatDisplayDate(colomboDateOf(new Date(receipt.issuedAt)))}`,
      `Recorded by: ${payment.recordedByName}`,
      '',
      'Applied to:',
      ...payment.allocations.map((a) => `  ${a.targetLabel}: ${formatLkr(a.amountCents)}${a.creditApplied ? ' (account credit)' : ''}`),
      ...(payment.unallocatedCents > 0 ? [`  Account credit: ${formatLkr(payment.unallocatedCents)}`] : []),
    ];
    return { bytes: await this.documents.pdf(`Receipt ${receipt.number}`, lines), filename: `receipt-${receipt.number}.pdf` };
  }
}
