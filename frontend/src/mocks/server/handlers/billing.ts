import { z } from "zod";
import type { InvoiceDetail, Payment, PaymentDetail } from "@/lib/api/types";
import {
  ALLOCATION_TARGETS,
  INVOICE_TYPES,
  PAYMENT_METHODS,
  REVERSAL_REASON_TYPES,
} from "@/lib/api/types";
import {
  createInvoice,
  generateInvoices,
  mustFind,
  recordPayment,
  reversePayment,
  syncInvoice,
  voidInvoice,
  waivePenalty,
  invalid,
} from "../../domain/engine";
import { formatDate } from "@/lib/utils/date";
import { formatMoney } from "@/lib/utils/money";
import { SA, SA_AC, SA_MG_AC_TN } from "../access";
import {
  assertLeaseAccess,
  cents,
  created,
  inRange,
  isoDate,
  pdfResponse,
  respondList,
  route,
  scopedLeaseIds,
} from "../http";

const createInvoiceBody = z.object({
  leaseId: z.string().min(1),
  type: z.enum(INVOICE_TYPES),
  description: z.string().min(2, "Describe what the invoice is for"),
  amountCents: cents.refine((v) => v > 0, "Amount must be above zero"),
  issueDate: isoDate,
  dueDate: isoDate,
  period: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable()
    .optional(),
});

const createPaymentBody = z.object({
  leaseId: z.string().min(1),
  amountCents: cents.refine((v) => v > 0, "Amount must be above zero"),
  method: z
    .enum(PAYMENT_METHODS)
    .refine((m) => m !== "DEPOSIT_ADJUSTMENT", "Deposit adjustments are created by settlements"),
  reference: z.string().nullable().optional(),
  paidAt: z.string().optional(),
  allocationMode: z.enum(["AUTO", "MANUAL"]),
  allocations: z
    .array(
      z.object({
        targetType: z.enum(ALLOCATION_TARGETS),
        invoiceId: z.string().optional(),
        penaltyId: z.string().optional(),
        amountCents: cents.refine((v) => v > 0),
      }),
    )
    .optional(),
});

function paymentDetail(ctx: { db: import("../../domain/db").Db }, payment: Payment): PaymentDetail {
  return { ...payment, allocations: ctx.db.allocations.filter((a) => a.paymentId === payment.id) };
}

export const billingHandlers = [
  // Invoices
  route("get", "/invoices", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const unitId = q.get("unitId");
    const unitLeaseIds = unitId
      ? new Set(ctx.db.leases.filter((l) => l.unitId === unitId).map((l) => l.id))
      : null;
    const items = ctx.db.invoices.filter(
      (i) =>
        (!own || own.has(i.leaseId)) &&
        (!q.get("status") || i.status === q.get("status")) &&
        (!q.get("type") || i.type === q.get("type")) &&
        (!q.get("leaseId") || i.leaseId === q.get("leaseId")) &&
        (!q.get("tenantId") || i.tenantId === q.get("tenantId")) &&
        (!unitLeaseIds || unitLeaseIds.has(i.leaseId)) &&
        (!q.get("period") || i.period === q.get("period")) &&
        inRange(i.dueDate, q.get("dueFrom"), q.get("dueTo")),
    );
    return respondList(ctx, items, {
      search: (i) => [i.number, i.tenantName, i.unitNo, i.description],
      defaultSort: "-dueDate",
    });
  }),
  route("get", "/invoices/:id", SA_MG_AC_TN, (ctx): InvoiceDetail => {
    const invoice = mustFind(ctx.db.invoices, ctx.params.id, "Invoice");
    assertLeaseAccess(ctx, invoice.leaseId);
    const live = (a: { paymentId: string }) =>
      ctx.db.payments.find((p) => p.id === a.paymentId)?.status !== "REVERSED";
    const allocations = ctx.db.allocations.filter((a) => a.invoiceId === invoice.id && live(a));
    return {
      ...invoice,
      allocations,
      creditAppliedCents: allocations
        .filter((a) => a.creditApplied)
        .reduce((sum, a) => sum + a.amountCents, 0),
      penalties: ctx.db.penalties.filter((p) => p.invoiceId === invoice.id),
      lineItems: ctx.db.invoiceLines
        .filter((l) => l.invoiceId === invoice.id)
        .map((l) => ({
          id: l.id,
          type: l.type,
          description: l.description,
          quantity: l.quantity,
          unitCostCents: l.unitCostCents,
          totalCents: l.totalCents,
        })),
    };
  }),
  route("post", "/invoices", SA_AC, async (ctx) => {
    const body = await ctx.json(createInvoiceBody);
    const lease = mustFind(ctx.db.leases, body.leaseId, "Lease");
    if (body.dueDate < body.issueDate)
      throw invalid("The due date is before the issue date", { dueDate: ["Choose a later date"] });
    const invoice = createInvoice(ctx.db, lease, body, ctx.today, false);
    ctx.audit("CREATE", "Invoice", invoice.id, {
      number: invoice.number,
      amountCents: invoice.amountCents,
    });
    return created(invoice);
  }),
  route("post", "/invoices/generate", SA_AC, async (ctx) => {
    const body = await ctx.json(
      z.object({ period: z.string().regex(/^\d{4}-\d{2}$/, "Use the format YYYY-MM") }),
    );
    const { created: made, skipped } = generateInvoices(ctx.db, body.period, ctx.today, ctx.today);
    ctx.audit("CREATE", "Invoice", null, { period: body.period, created: made.length, skipped });
    return { period: body.period, created: made.length, skipped };
  }),
  route("post", "/invoices/:id/send", SA_AC, (ctx) => {
    const invoice = mustFind(ctx.db.invoices, ctx.params.id, "Invoice");
    if (invoice.status === "VOID") throw invalid("A void invoice cannot be sent");
    invoice.sentAt ??= ctx.now;
    syncInvoice(invoice, ctx.today);
    ctx.audit("UPDATE", "Invoice", invoice.id, { sentAt: invoice.sentAt });
    return invoice;
  }),
  route("post", "/invoices/:id/void", SA_AC, async (ctx) => {
    const invoice = mustFind(ctx.db.invoices, ctx.params.id, "Invoice");
    const body = await ctx.json(z.object({ reason: z.string().min(2, "Give a reason") }));
    const voided = voidInvoice(ctx.db, invoice, body.reason, ctx.today, ctx.today);
    ctx.audit("VOID", "Invoice", invoice.id, { reason: body.reason });
    return voided;
  }),
  route("get", "/invoices/:id/pdf", SA_MG_AC_TN, (ctx) => {
    const invoice = mustFind(ctx.db.invoices, ctx.params.id, "Invoice");
    assertLeaseAccess(ctx, invoice.leaseId);
    return pdfResponse(
      `Invoice ${invoice.number}`,
      [
        `Tenant ${invoice.tenantName}`,
        `Unit ${invoice.unitNo}`,
        invoice.description,
        `Issued ${invoice.issueDate}   Due ${invoice.dueDate}`,
        `Amount ${formatMoney(invoice.amountCents)}`,
        `Paid ${formatMoney(invoice.paidCents)}`,
        `Balance ${formatMoney(invoice.balanceCents)}`,
        `Status ${invoice.status}`,
      ],
      `${invoice.number}.pdf`,
    );
  }),

  // Payments
  route("get", "/payments", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const items = ctx.db.payments.filter(
      (p) =>
        (!own || own.has(p.leaseId)) &&
        (!q.get("leaseId") || p.leaseId === q.get("leaseId")) &&
        (!q.get("tenantId") || p.tenantId === q.get("tenantId")) &&
        (!q.get("method") || p.method === q.get("method")) &&
        inRange(p.paidAt, q.get("from"), q.get("to")),
    );
    return respondList(ctx, items, {
      search: (p) => [p.tenantName, p.unitNo, p.reference],
      defaultSort: "-paidAt",
    });
  }),
  route("get", "/payments/:id", SA_MG_AC_TN, (ctx) => {
    const payment = mustFind(ctx.db.payments, ctx.params.id, "Payment");
    assertLeaseAccess(ctx, payment.leaseId);
    return paymentDetail(ctx, payment);
  }),
  route("post", "/payments", SA_AC, async (ctx) => {
    const body = await ctx.json(createPaymentBody);
    if (body.allocationMode === "MANUAL" && !body.allocations?.length) {
      throw invalid("Choose what this payment covers", {
        allocations: ["Add at least one allocation"],
      });
    }
    const result = recordPayment(ctx.db, {
      leaseId: body.leaseId,
      amountCents: body.amountCents,
      method: body.method,
      reference: body.reference ?? null,
      paidAt: body.paidAt ?? ctx.now,
      mode: body.allocationMode,
      allocations: body.allocations,
      recordedBy: { id: ctx.user?.id ?? "", name: ctx.user?.name ?? "" },
    });
    ctx.audit("PAYMENT", "Payment", result.payment.id, {
      amountCents: body.amountCents,
      method: body.method,
    });
    return created(result);
  }),

  route("post", "/payments/:id/reverse", SA_AC, async (ctx) => {
    const payment = mustFind(ctx.db.payments, ctx.params.id, "Payment");
    const body = await ctx.json(
      z.object({
        reasonType: z.enum(REVERSAL_REASON_TYPES),
        reason: z.string().trim().min(5, "Give a reason of at least 5 characters"),
      }),
    );
    const reversed = reversePayment(
      ctx.db,
      payment,
      body.reason,
      { id: ctx.user?.id ?? "", name: ctx.user?.name ?? "" },
      ctx.now,
      body.reasonType,
    );
    ctx.audit(
      "REVERSE",
      "Payment",
      payment.id,
      { status: "REVERSED", reasonType: body.reasonType, reason: body.reason },
      { status: "POSTED", amountCents: payment.amountCents },
    );
    return paymentDetail(ctx, reversed);
  }),

  // Receipts
  route("get", "/receipts", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const items = ctx.db.receipts.filter(
      (r) =>
        (!own || own.has(r.leaseId)) &&
        (!q.get("leaseId") || r.leaseId === q.get("leaseId")) &&
        (!q.get("tenantId") ||
          ctx.db.leases.find((l) => l.id === r.leaseId)?.tenantId === q.get("tenantId")) &&
        inRange(r.issuedAt, q.get("from"), q.get("to")),
    );
    return respondList(ctx, items, {
      search: (r) => [r.number, r.tenantName, r.unitNo],
      defaultSort: "-issuedAt",
    });
  }),
  route("get", "/receipts/:id", SA_MG_AC_TN, (ctx) => {
    const receipt = mustFind(ctx.db.receipts, ctx.params.id, "Receipt");
    assertLeaseAccess(ctx, receipt.leaseId);
    return receipt;
  }),
  route("get", "/receipts/:id/pdf", SA_MG_AC_TN, (ctx) => {
    const receipt = mustFind(ctx.db.receipts, ctx.params.id, "Receipt");
    assertLeaseAccess(ctx, receipt.leaseId);
    const allocations = ctx.db.allocations.filter((a) => a.paymentId === receipt.paymentId);
    return pdfResponse(
      `Receipt ${receipt.number}`,
      [
        `Received from ${receipt.tenantName}`,
        `Unit ${receipt.unitNo}`,
        `Amount ${formatMoney(receipt.amountCents)} by ${receipt.method}`,
        `Issued ${formatDate(receipt.issuedAt)}`,
        ...(receipt.status === "REVERSED" ? ["REVERSED: this payment was reversed"] : []),
        "Applied to:",
        ...allocations.map((a) => `  ${a.targetLabel}  ${formatMoney(a.amountCents)}`),
      ],
      `${receipt.number}.pdf`,
    );
  }),

  // Penalties
  route("get", "/penalties", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const tenantId = q.get("tenantId");
    const leaseIds = tenantId
      ? new Set(ctx.db.leases.filter((l) => l.tenantId === tenantId).map((l) => l.id))
      : null;
    const items = ctx.db.penalties.filter(
      (p) =>
        (!own || own.has(p.leaseId)) &&
        (!q.get("leaseId") || p.leaseId === q.get("leaseId")) &&
        (!leaseIds || leaseIds.has(p.leaseId)) &&
        (!q.get("invoiceId") || p.invoiceId === q.get("invoiceId")) &&
        (!q.get("status") || p.status === q.get("status")) &&
        inRange(p.date, q.get("from"), q.get("to")),
    );
    return respondList(ctx, items, {
      search: (p) => [p.tenantName, p.unitNo, p.invoiceNumber],
      defaultSort: "-date",
    });
  }),
  route("get", "/penalties/:id", SA_MG_AC_TN, (ctx) => {
    const penalty = mustFind(ctx.db.penalties, ctx.params.id, "Penalty");
    assertLeaseAccess(ctx, penalty.leaseId);
    return penalty;
  }),
  route("post", "/penalties/:id/waive", SA, async (ctx) => {
    const penalty = mustFind(ctx.db.penalties, ctx.params.id, "Penalty");
    const body = await ctx.json(z.object({ reason: z.string().min(2, "Give a reason") }));
    const waived = waivePenalty(
      ctx.db,
      penalty,
      body.reason,
      { id: ctx.user?.id ?? "", name: ctx.user?.name ?? "" },
      ctx.now,
    );
    ctx.audit("WAIVE", "Penalty", penalty.id, { reason: body.reason });
    return waived;
  }),
];
