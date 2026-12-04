"use client";

import { useState } from "react";
import { Printer, ReceiptText, Undo2 } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { StickyActionBar } from "@/components/common/fab";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { receiptsApi, type Id } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/utils";
import { usePayment, useReceipt } from "../hooks/use-payments";
import { METHOD_LABELS } from "../lib/labels";
import { PdfButtons } from "./pdf-buttons";
import { ReversePaymentDialog } from "./reverse-payment-dialog";

/**
 * Receipt styled like a printed slip. On screen the paper is a white card with dashed rules, and
 * when printed only the paper is on the page: the app shell, headers and buttons are hidden with
 * the `print:hidden` variant.
 */
export function ReceiptDetail({ id }: { id: Id }) {
  const { data: receipt, isLoading, isError } = useReceipt(id);
  const { data: payment } = usePayment(receipt?.paymentId);
  const { user } = useAuth();
  const [reversing, setReversing] = useState(false);
  const canReverse = user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT";

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mx-auto h-96 w-full max-w-md rounded-2xl" />
      </div>
    );
  }
  if (isError || !receipt) {
    return (
      <>
        <BackLink href="/billing/receipts" label="Receipts" />
        <SectionCard>
          <EmptyState
            icon={ReceiptText}
            title="Receipt not found"
            description="It may have been removed, or you may not have access to it."
          />
        </SectionCard>
      </>
    );
  }

  const reversed = receipt.status === "REVERSED";
  const showReverse =
    canReverse && !reversed && !!payment && payment.method !== "DEPOSIT_ADJUSTMENT";

  return (
    <>
      <div className="print:hidden">
        <BackLink href="/billing/receipts" label="Receipts" />
        <PageHeader
          title={receipt.number}
          description={`${receipt.tenantName}, unit ${receipt.unitNo}`}
          actions={
            <>
              {showReverse && (
                <Button
                  type="button"
                  variant="outline"
                  className="hidden text-danger-strong md:inline-flex"
                  onClick={() => setReversing(true)}
                >
                  <Undo2 /> Reverse payment
                </Button>
              )}
              <Button
                type="button"
                onClick={() => window.print()}
                className="hidden md:inline-flex"
              >
                <Printer /> Print receipt
              </Button>
              <PdfButtons load={() => receiptsApi.pdf(receipt.id)} />
            </>
          }
        />
      </div>

      <article
        aria-label={`Receipt ${receipt.number}`}
        className="mx-auto w-full max-w-md rounded-2xl border bg-white p-5 text-navy-900 shadow-soft md:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
      >
        {reversed && (
          <div
            role="status"
            className="mb-4 rounded-xl border-2 border-danger-strong px-4 py-3 text-center text-danger-strong"
          >
            <p className="text-xl font-extrabold tracking-widest">REVERSED</p>
            {payment?.reversedAt && (
              <p className="mt-1 text-xs">
                {formatDate(payment.reversedAt)}
                {payment.reversedByName ? ` by ${payment.reversedByName}` : ""}
                {payment.reverseReason ? `: ${payment.reverseReason}` : ""}
              </p>
            )}
          </div>
        )}
        <header className="border-b-2 border-dashed pb-4 text-center">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            Payment receipt
          </p>
          <h2 className="mt-1 text-2xl font-bold">{receipt.number}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(receipt.issuedAt)}</p>
          {reversed && (
            <div className="mt-2 print:hidden">
              <StatusBadge status="REVERSED" />
            </div>
          )}
        </header>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b-2 border-dashed py-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Received from</dt>
            <dd className="font-semibold">{receipt.tenantName}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Unit</dt>
            <dd className="font-semibold">{receipt.unitNo}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Method</dt>
            <dd className="font-semibold">{METHOD_LABELS[receipt.method]}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Reference</dt>
            <dd className="font-semibold break-words">{payment?.reference ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Payment date</dt>
            <dd className="font-semibold">{payment ? formatDate(payment.paidAt) : "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Received by</dt>
            <dd className="font-semibold">{payment?.recordedByName ?? "-"}</dd>
          </div>
        </dl>

        <section className="border-b-2 border-dashed py-4" aria-label="Applied to">
          <h3 className="mb-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            Applied to
          </h3>
          {!payment ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <ul className="space-y-1.5 text-sm">
              {payment.allocations.map((a) => (
                <li key={a.id} className="flex justify-between gap-3">
                  <span className={reversed ? "line-through" : undefined}>
                    {a.creditApplied ? `${a.targetLabel} (credit)` : a.targetLabel}
                  </span>
                  <MoneyText cents={a.amountCents} />
                </li>
              ))}
              {payment.unallocatedCents > 0 && (
                <li className="flex justify-between gap-3">
                  <span>Account credit</span>
                  <MoneyText cents={payment.unallocatedCents} />
                </li>
              )}
              {payment.allocations.length === 0 && payment.unallocatedCents === 0 && (
                <li className="text-muted-foreground">No allocation recorded.</li>
              )}
            </ul>
          )}
        </section>

        <footer className="pt-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-semibold uppercase">Total received</span>
            <MoneyText cents={receipt.amountCents} className="text-2xl font-bold" />
          </div>
          <p className="mt-6 text-center text-xs text-muted-foreground">
            Thank you. This receipt was generated by the Rental Management System.
          </p>
        </footer>
      </article>

      <StickyActionBar className="mt-4 flex gap-2 md:hidden">
        {showReverse && (
          <Button
            type="button"
            size="lg"
            variant="outline"
            className="text-danger-strong"
            onClick={() => setReversing(true)}
          >
            <Undo2 /> Reverse
          </Button>
        )}
        <Button type="button" size="lg" onClick={() => window.print()}>
          <Printer /> Print receipt
        </Button>
      </StickyActionBar>
      {payment && (
        <ReversePaymentDialog
          payment={reversing ? payment : null}
          receiptNumber={receipt.number}
          onClose={() => setReversing(false)}
        />
      )}
    </>
  );
}
