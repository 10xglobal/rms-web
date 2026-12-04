"use client";

import Link from "next/link";
import { FileText, HandCoins, Receipt } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { StickyActionBar } from "@/components/common/fab";
import { InfoList } from "@/components/common/info-list";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ALL_ROWS, invoicesApi, type Id, type InvoiceDetail as InvoiceDetailData } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { COST_TYPE_LABELS } from "@/features/maintenance/lib/jobs";
import { PenaltyAccrualList } from "@/features/penalties/components/penalty-accrual-list";
import { useInvoice } from "../hooks/use-invoices";
import { usePayments } from "../hooks/use-payments";
import { recordPaymentHref } from "../lib/links";
import { INVOICE_TYPE_LABELS, METHOD_LABELS, formatPeriod } from "../lib/labels";
import { PdfButtons } from "./pdf-buttons";

function LineItems({ invoice }: { invoice: InvoiceDetailData }) {
  const label =
    invoice.type === "RENT" ? `Rent for ${formatPeriod(invoice.period)}` : invoice.description;
  return (
    <SectionCard title="Line items">
      {invoice.lineItems.length > 0 && (
        <p className="mb-1 text-xs text-muted-foreground">{invoice.description}</p>
      )}
      <ul className="divide-y">
        {invoice.lineItems.length > 0 ? (
          invoice.lineItems.map((line) => (
            <li key={line.id} className="flex items-start justify-between gap-4 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{line.description}</p>
                <p className="text-xs text-muted-foreground">
                  {COST_TYPE_LABELS[line.type]}, {line.quantity} x{" "}
                  <MoneyText cents={line.unitCostCents} />
                </p>
              </div>
              <MoneyText cents={line.totalCents} className="text-sm font-medium" />
            </li>
          ))
        ) : (
          <li className="flex items-start justify-between gap-4 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted-foreground">
                {INVOICE_TYPE_LABELS[invoice.type]}
                {invoice.type === "RENT" && invoice.description ? `, ${invoice.description}` : ""}
              </p>
            </div>
            <MoneyText cents={invoice.amountCents} className="text-sm font-medium" />
          </li>
        )}
      </ul>
      <dl className="mt-2 space-y-1.5 border-t pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Total</dt>
          <dd>
            <MoneyText cents={invoice.amountCents} />
          </dd>
        </div>
        {invoice.creditAppliedCents > 0 && (
          <div className="flex justify-between text-success-strong">
            <dt>Credit applied</dt>
            <dd>
              <MoneyText cents={invoice.creditAppliedCents} />
            </dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Paid</dt>
          <dd>
            <MoneyText cents={invoice.paidCents - invoice.creditAppliedCents} />
          </dd>
        </div>
        <div className="flex justify-between font-semibold">
          <dt>Balance due</dt>
          <dd>
            <MoneyText cents={invoice.balanceCents} />
          </dd>
        </div>
      </dl>
    </SectionCard>
  );
}

function PaymentHistory({ invoice }: { invoice: InvoiceDetailData }) {
  const payments = usePayments({ ...ALL_ROWS, leaseId: invoice.leaseId });
  const byId = new Map((payments.data?.items ?? []).map((p) => [p.id, p]));
  return (
    <SectionCard title="Payment history">
      {invoice.allocations.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          tone="amber"
          title="No payments yet"
          description="Payments applied to this invoice will be listed here."
          className="py-6"
        />
      ) : (
        <ul className="divide-y">
          {invoice.allocations.map((a) => {
            const payment = byId.get(a.paymentId);
            return (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {a.creditApplied ? "Credit applied, " : ""}
                    {payment ? <DateText value={payment.paidAt} /> : "Payment"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {payment ? METHOD_LABELS[payment.method] : ""}
                    {payment?.reference ? `, ref ${payment.reference}` : ""}
                  </p>
                </div>
                <MoneyText cents={a.amountCents} className="text-sm font-semibold" />
                {payment?.receiptId && (
                  <Button asChild size="sm" variant="outline" aria-label="View receipt">
                    <Link href={`/billing/receipts/${payment.receiptId}`}>
                      <Receipt /> Receipt
                    </Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

export function InvoiceDetail({ id }: { id: Id }) {
  const { user } = useAuth();
  const { data: invoice, isLoading, isError } = useInvoice(id);
  const canRecord = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !invoice) {
    return (
      <>
        <BackLink href="/billing/invoices" label="Invoices" />
        <SectionCard>
          <EmptyState
            icon={FileText}
            title="Invoice not found"
            description="It may have been removed, or you may not have access to it."
          />
        </SectionCard>
      </>
    );
  }

  const payable = canRecord && invoice.balanceCents > 0 && invoice.status !== "VOID";
  const href = recordPaymentHref({ leaseId: invoice.leaseId, invoiceId: invoice.id });

  return (
    <>
      <BackLink href="/billing/invoices" label="Invoices" />
      <PageHeader
        title={invoice.number}
        badge={<StatusBadge status={invoice.status} />}
        description={`${invoice.tenantName}, unit ${invoice.unitNo}`}
        actions={
          <>
            <PdfButtons load={() => invoicesApi.pdf(invoice.id)} />
            {payable && (
              <Button asChild className="hidden lg:inline-flex">
                <Link href={href}>
                  <HandCoins /> Record payment
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
            <KpiCard label="Amount" value={<MoneyText cents={invoice.amountCents} />} tone="blue" />
            <KpiCard label="Paid" value={<MoneyText cents={invoice.paidCents} />} tone="green" />
            <KpiCard
              label="Balance"
              value={<MoneyText cents={invoice.balanceCents} />}
              tone={invoice.balanceCents > 0 ? "red" : "green"}
            />
          </div>
          <LineItems invoice={invoice} />
          <PaymentHistory invoice={invoice} />
        </div>
        <div className="space-y-4">
          <SectionCard title="Details">
            <InfoList
              className="grid-cols-2 md:grid-cols-2"
              items={[
                { label: "Issued", value: <DateText value={invoice.issueDate} /> },
                { label: "Due", value: <DateText value={invoice.dueDate} /> },
                { label: "Type", value: INVOICE_TYPE_LABELS[invoice.type] },
                { label: "Period", value: formatPeriod(invoice.period) },
                {
                  label: "Lease",
                  value: (
                    <Link href={`/leases/${invoice.leaseId}`} className="text-info underline">
                      Unit {invoice.unitNo}
                    </Link>
                  ),
                },
                {
                  label: "Sent",
                  value: invoice.sentAt ? <DateText value={invoice.sentAt} /> : "Not sent",
                },
              ]}
            />
          </SectionCard>
          <SectionCard title="Penalty history">
            <PenaltyAccrualList invoiceId={invoice.id} />
          </SectionCard>
        </div>
      </div>

      {payable && (
        <StickyActionBar className="mt-4 lg:hidden">
          <Button asChild size="lg">
            <Link href={href}>
              <HandCoins /> Record payment
            </Link>
          </Button>
        </StickyActionBar>
      )}
    </>
  );
}
