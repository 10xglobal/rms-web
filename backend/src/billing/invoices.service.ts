import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  GenerateInvoicesResponse,
  Invoice,
  InvoiceDetail,
  Paginated,
} from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { formatLkr, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { dbDate, formatDisplayDate } from '../common/time/dates';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { ownLeases } from './access';
import { BillingEngine } from './billing-engine';
import type { CreateInvoiceDto, InvoiceFiltersDto } from './billing.dto';
import {
  INVOICE_INCLUDE,
  PENALTY_INCLUDE,
  invoiceStatusWhere,
  toAllocation,
  toInvoice,
  toPenalty,
} from './billing.mappers';

const INVOICE_SORT = {
  dueDate: (d: Prisma.SortOrder) => ({ dueDate: d }),
  issueDate: (d: Prisma.SortOrder) => ({ issueDate: d }),
  number: (d: Prisma.SortOrder) => ({ number: d }),
  amountCents: (d: Prisma.SortOrder) => ({ amount: d }),
  paidCents: (d: Prisma.SortOrder) => ({ paid: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  period: (d: Prisma.SortOrder) => ({ period: d }),
  type: (d: Prisma.SortOrder) => ({ type: d }),
  unitNo: (d: Prisma.SortOrder) => ({ lease: { unit: { unitNo: d } } }),
  tenantName: (d: Prisma.SortOrder) => ({ lease: { tenant: { fullName: d } } }),
};

@Injectable()
export class InvoicesService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly prisma: PrismaService,
    private readonly engine: BillingEngine,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(query: InvoiceFiltersDto, user: AuthUser): Promise<Paginated<Invoice>> {
    const today = this.clock.today();
    const and: Prisma.InvoiceWhereInput[] = [];
    const own = ownLeases(user);
    if (own) and.push({ lease: own });
    if (query.status) and.push(invoiceStatusWhere(query.status, today));
    if (query.type) and.push({ type: query.type });
    if (query.leaseId) and.push({ leaseId: query.leaseId });
    if (query.tenantId) and.push({ lease: { tenantId: query.tenantId } });
    if (query.unitId) and.push({ lease: { unitId: query.unitId } });
    if (query.period) and.push({ period: query.period });
    if (query.dueFrom) and.push({ dueDate: { gte: dbDate(query.dueFrom) } });
    if (query.dueTo) and.push({ dueDate: { lte: dbDate(query.dueTo) } });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({
        OR: [
          { number: contains },
          { description: contains },
          { lease: { unit: { unitNo: contains } } },
          { lease: { tenant: { fullName: contains } } },
        ],
      });
    }
    const where: Prisma.InvoiceWhereInput = and.length ? { AND: and } : {};
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        include: INVOICE_INCLUDE,
        orderBy: orderByFor<Prisma.InvoiceOrderByWithRelationInput>(query.sort, INVOICE_SORT, '-dueDate'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return toPaginated(rows.map((r) => toInvoice(r, today)), total, window);
  }

  private async findAccessible(id: string, user: AuthUser) {
    const row = await this.prisma.invoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!row) throw Errors.notFound('Invoice');
    if (user.role === 'TENANT' && row.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    return row;
  }

  async get(id: string, user: AuthUser): Promise<InvoiceDetail> {
    const row = await this.findAccessible(id, user);
    const [allocations, penalties, lines] = await Promise.all([
      this.prisma.paymentAllocation.findMany({
        where: { invoiceId: id, payment: { status: 'POSTED' } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.penalty.findMany({ where: { invoiceId: id }, include: PENALTY_INCLUDE, orderBy: { date: 'asc' } }),
      this.prisma.invoiceLine.findMany({ where: { invoiceId: id }, orderBy: { position: 'asc' } }),
    ]);
    const live = allocations.map(toAllocation);
    return {
      ...toInvoice(row, this.clock.today()),
      allocations: live,
      penalties: penalties.map(toPenalty),
      lineItems: lines.map((l) => ({
        id: l.id,
        type: l.type,
        description: l.description,
        quantity: l.quantity.toNumber(),
        unitCostCents: toCents(l.unitCost),
        totalCents: toCents(l.total),
      })),
      creditAppliedCents: live.filter((a) => a.creditApplied).reduce((sum, a) => sum + a.amountCents, 0),
    };
  }

  /** Manual invoice (SA, AC): starts as DRAFT, account credit is applied at once (4.5). */
  async create(body: CreateInvoiceDto): Promise<Invoice> {
    if (body.dueDate < body.issueDate) {
      throw Errors.invalid('The due date is before the issue date', { dueDate: ['Choose a later date'] });
    }
    const today = this.clock.today();
    const id = await this.prisma.$transaction(async (tx) => {
      await this.engine.lockLease(tx, body.leaseId);
      const period = body.period ?? null;
      if (body.type === 'RENT' && period) {
        const exists = await tx.invoice.findFirst({
          where: { leaseId: body.leaseId, type: 'RENT', period, status: { not: 'VOID' } },
          select: { number: true },
        });
        if (exists) throw Errors.conflict(`Rent for ${period} is already invoiced (${exists.number})`);
      }
      const invoiceId = await this.engine.createInvoice(
        tx,
        {
          leaseId: body.leaseId,
          type: body.type,
          period,
          description: body.description,
          amountCents: body.amountCents,
          issueDate: body.issueDate,
          dueDate: body.dueDate,
        },
        { today, sent: false, at: this.clock.now() },
      );
      const created = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Invoice',
        entityId: invoiceId,
        after: { number: created.number, amountCents: body.amountCents, type: body.type },
      });
      return invoiceId;
    });
    return toInvoice(await this.prisma.invoice.findUniqueOrThrow({ where: { id }, include: INVOICE_INCLUDE }), today);
  }

  /** On demand run of the monthly generator (4.1). Idempotent per lease and period. */
  async generate(period: string): Promise<GenerateInvoicesResponse> {
    const today = this.clock.today();
    const result = await this.engine.generateInvoices(this.prisma, period, { issueDate: today, today, at: this.clock.now() });
    await this.audit.record(this.prisma, {
      action: 'CREATE',
      entity: 'Invoice',
      after: { period, created: result.created.length, skipped: result.skipped },
    });
    return { period, created: result.created.length, skipped: result.skipped };
  }

  async send(id: string): Promise<Invoice> {
    const today = this.clock.today();
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.invoice.findUnique({ where: { id } });
      if (!row) throw Errors.notFound('Invoice');
      if (row.status === 'VOID') throw Errors.invalid('A void invoice cannot be sent');
      if (row.sentAt) return;
      const sentAt = this.clock.now();
      await tx.invoice.update({
        where: { id },
        data: { sentAt, status: row.status === 'DRAFT' ? 'SENT' : row.status },
      });
      await this.engine.syncInvoiceStatuses(tx, today);
      await this.audit.record(tx, { action: 'UPDATE', entity: 'Invoice', entityId: id, after: { sentAt } });
    });
    return toInvoice(await this.prisma.invoice.findUniqueOrThrow({ where: { id }, include: INVOICE_INCLUDE }), today);
  }

  async void(id: string, reason: string): Promise<Invoice> {
    const today = this.clock.today();
    await this.prisma.$transaction(async (tx) => {
      await this.engine.voidInvoice(tx, id, reason, { today, at: this.clock.now() });
      await this.audit.record(tx, { action: 'VOID', entity: 'Invoice', entityId: id, after: { reason } });
    });
    return toInvoice(await this.prisma.invoice.findUniqueOrThrow({ where: { id }, include: INVOICE_INCLUDE }), today);
  }

  async pdf(id: string, user: AuthUser): Promise<{ bytes: Buffer; filename: string }> {
    const invoice = await this.get(id, user);
    const property = await this.prisma.property.findFirst({ orderBy: { createdAt: 'asc' } });
    const lines = [
      property ? `${property.name}, ${property.address}` : '',
      property ? `${property.contactPhone}  ${property.contactEmail}` : '',
      '',
      `Tenant: ${invoice.tenantName}`,
      `Unit: ${invoice.unitNo}`,
      invoice.period ? `Period: ${invoice.period}` : '',
      `Description: ${invoice.description}`,
      `Issued: ${formatDisplayDate(invoice.issueDate)}    Due: ${formatDisplayDate(invoice.dueDate)}`,
      ...invoice.lineItems.map((l) => `  ${l.description}: ${l.quantity} x ${formatLkr(l.unitCostCents)} = ${formatLkr(l.totalCents)}`),
      `Amount: ${formatLkr(invoice.amountCents)}`,
      ...(invoice.creditAppliedCents > 0 ? [`Credit applied: ${formatLkr(invoice.creditAppliedCents)}`] : []),
      `Paid: ${formatLkr(invoice.paidCents - invoice.creditAppliedCents)}`,
      `Balance: ${formatLkr(invoice.balanceCents)}`,
      `Status: ${invoice.status.replace('_', ' ')}`,
      '',
      ...(property?.bankName
        ? [
            'Pay by bank transfer to:',
            `${property.bankAccountName ?? ''}, ${property.bankName}, ${property.bankBranch ?? ''}`,
            `Account ${property.bankAccountNumber ?? ''}, reference ${invoice.number}`,
          ]
        : []),
    ].filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''));
    return { bytes: await this.documents.pdf(`Invoice ${invoice.number}`, lines), filename: `invoice-${invoice.number}.pdf` };
  }
}
