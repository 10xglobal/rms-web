import type { InvoiceStatus, Prisma } from '@prisma/client';
import type {
  Invoice,
  LedgerEntry,
  Payment,
  PaymentAllocation,
  Penalty,
  Receipt,
} from '../contract/types';
import { deriveInvoiceStatus } from '../common/domain/rules';
import { toCents } from '../common/money/money';
import { dbDate, type IsoDate, isoDate, isoDateTime, isoDateTimeOrNull } from '../common/time/dates';

/** Lease fields every billing row repeats: tenant and unit. */
export const LEASE_REF = {
  select: { tenantId: true, unit: { select: { unitNo: true } }, tenant: { select: { fullName: true } } },
} satisfies Prisma.LeaseDefaultArgs;

export const INVOICE_INCLUDE = { lease: LEASE_REF } satisfies Prisma.InvoiceInclude;
export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

export const PAYMENT_INCLUDE = {
  lease: LEASE_REF,
  recordedBy: { select: { name: true } },
  reversedBy: { select: { name: true } },
  receipt: { select: { id: true } },
  allocations: { select: { amount: true } },
} satisfies Prisma.PaymentInclude;
export type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

export const RECEIPT_INCLUDE = {
  payment: { select: { leaseId: true, amount: true, method: true, lease: LEASE_REF } },
} satisfies Prisma.ReceiptInclude;
export type ReceiptRow = Prisma.ReceiptGetPayload<{ include: typeof RECEIPT_INCLUDE }>;

export const PENALTY_INCLUDE = {
  lease: LEASE_REF,
  invoice: { select: { number: true } },
} satisfies Prisma.PenaltyInclude;
export type PenaltyRow = Prisma.PenaltyGetPayload<{ include: typeof PENALTY_INCLUDE }>;

export type AllocationRow = Prisma.PaymentAllocationGetPayload<object>;
export type LedgerRow = Prisma.LedgerEntryGetPayload<object>;

/** The status the rules give today. The stored one can lag until the sync job runs. */
export function invoiceStatusOn(
  row: { status: InvoiceStatus; amount: Prisma.Decimal; paid: Prisma.Decimal; dueDate: Date; sentAt: Date | null },
  today: IsoDate,
): InvoiceStatus {
  return deriveInvoiceStatus({
    current: row.status,
    amountCents: toCents(row.amount),
    paidCents: toCents(row.paid),
    dueDate: isoDate(row.dueDate),
    today,
    sent: row.sentAt !== null,
  });
}

/**
 * Where clause matching the derived status, so list filters agree with what the API returns even
 * before the nightly sync has stored the new status.
 */
export function invoiceStatusWhere(status: InvoiceStatus, today: IsoDate): Prisma.InvoiceWhereInput {
  const day = dbDate(today);
  const open: Prisma.InvoiceWhereInput = { status: { notIn: ['VOID', 'PAID'] } };
  switch (status) {
    case 'VOID':
    case 'PAID':
      return { status };
    case 'OVERDUE':
      return { ...open, dueDate: { lt: day } };
    case 'PARTLY_PAID':
      return { ...open, dueDate: { gte: day }, paid: { gt: 0 } };
    case 'SENT':
      return { ...open, dueDate: { gte: day }, paid: 0, sentAt: { not: null } };
    case 'DRAFT':
      return { ...open, dueDate: { gte: day }, paid: 0, sentAt: null };
  }
}

export function toInvoice(row: InvoiceRow, today: IsoDate): Invoice {
  const status = invoiceStatusOn(row, today);
  const amountCents = toCents(row.amount);
  const paidCents = toCents(row.paid);
  return {
    id: row.id,
    number: row.number,
    leaseId: row.leaseId,
    tenantId: row.lease.tenantId,
    tenantName: row.lease.tenant.fullName,
    unitNo: row.lease.unit.unitNo,
    type: row.type,
    period: row.period,
    description: row.description,
    amountCents,
    paidCents,
    balanceCents: status === 'VOID' ? 0 : amountCents - paidCents,
    issueDate: isoDate(row.issueDate),
    dueDate: isoDate(row.dueDate),
    status,
    sentAt: isoDateTimeOrNull(row.sentAt),
    maintenanceJobId: row.maintenanceJobId,
  };
}

export function toAllocation(row: AllocationRow): PaymentAllocation {
  return {
    id: row.id,
    paymentId: row.paymentId,
    targetType: row.targetType,
    invoiceId: row.invoiceId,
    penaltyId: row.penaltyId,
    targetLabel: row.targetLabel,
    amountCents: toCents(row.amount),
    creditApplied: row.creditApplied,
  };
}

export function toPayment(row: PaymentRow): Payment {
  const amountCents = toCents(row.amount);
  return {
    id: row.id,
    leaseId: row.leaseId,
    tenantId: row.lease.tenantId,
    tenantName: row.lease.tenant.fullName,
    unitNo: row.lease.unit.unitNo,
    amountCents,
    method: row.method,
    reference: row.reference,
    paidAt: isoDateTime(row.paidAt),
    recordedById: row.recordedById,
    recordedByName: row.recordedBy.name,
    receiptId: row.receipt?.id ?? null,
    allocatedCents: row.allocations.reduce((sum, a) => sum + toCents(a.amount), 0),
    unallocatedCents: toCents(row.unallocated),
    status: row.status,
    reversedAt: isoDateTimeOrNull(row.reversedAt),
    reversedById: row.reversedById,
    reversedByName: row.reversedBy?.name ?? null,
    reverseReason: row.reverseReason,
    reverseReasonType: row.reverseReasonType,
  };
}

export function toReceipt(row: ReceiptRow): Receipt {
  return {
    id: row.id,
    number: row.number,
    paymentId: row.paymentId,
    leaseId: row.payment.leaseId,
    tenantName: row.payment.lease.tenant.fullName,
    unitNo: row.payment.lease.unit.unitNo,
    amountCents: toCents(row.payment.amount),
    method: row.payment.method,
    issuedAt: isoDateTime(row.issuedAt),
    status: row.status,
  };
}

export function toPenalty(row: PenaltyRow): Penalty {
  return {
    id: row.id,
    leaseId: row.leaseId,
    tenantName: row.lease.tenant.fullName,
    unitNo: row.lease.unit.unitNo,
    invoiceId: row.invoiceId,
    invoiceNumber: row.invoice.number,
    date: isoDate(row.date),
    overdueBaseCents: toCents(row.overdueBase),
    rateBps: row.rateBps,
    amountCents: toCents(row.amount),
    paidCents: toCents(row.paid),
    status: row.status,
    waivedById: row.waivedById,
    waiveReason: row.waiveReason,
    waivedAt: isoDateTimeOrNull(row.waivedAt),
  };
}

export function toLedgerEntry(row: LedgerRow): LedgerEntry {
  return {
    id: row.id,
    leaseId: row.leaseId,
    type: row.type,
    debitCents: toCents(row.debit),
    creditCents: toCents(row.credit),
    balanceAfterCents: toCents(row.balanceAfter),
    description: row.description,
    sourceRef: { type: row.sourceType, id: row.sourceId },
    createdAt: isoDateTime(row.createdAt),
  };
}
