"use client";

import { Printer, ReceiptText } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { StickyActionBar } from "@/components/common/fab";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { receiptsApi, type Id } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils";
import { usePayment, useReceipt } from "../hooks/use-payments";
import { METHOD_LABELS } from "../lib/labels";
import { PdfButtons } from "./pdf-buttons";

/**
 * Receipt styled like a printed slip. On screen the paper is a white card with dashed rules, and
 * when printed only the paper is on the page: the app shell, headers and buttons are hidden with
 * the `print:hidden` variant.
 */
export function ReceiptDetail({ id }: { id: Id }) {
  const { data: receipt, isLoading, isError } = useReceipt(id);
  const { data: payment } = usePayment(receipt?.paymentId);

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

  return (
    <>
      <div className="print:hidden">
        <BackLink href="/billing/receipts" label="Receipts" />
        <PageHeader
          title={receipt.number}
          description={`${receipt.tenantName}, unit ${receipt.unitNo}`}
          actions={
            <>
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
        <header className="border-b-2 border-dashed pb-4 text-center">
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            Payment receipt
          </p>
          <h2 className="mt-1 text-2xl font-bold">{receipt.number}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(receipt.issuedAt)}</p>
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
                  <span>{a.targetLabel}</span>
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

      <StickyActionBar className="mt-4 md:hidden">
        <Button type="button" size="lg" onClick={() => window.print()}>
          <Printer /> Print receipt
        </Button>
      </StickyActionBar>
    </>
  );
}
