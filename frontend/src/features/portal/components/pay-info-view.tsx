"use client";

import { useState } from "react";
import { Check, Copy, Landmark, Mail, Phone } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useInvoices } from "@/features/billing/hooks/use-invoices";
import { toast } from "@/lib/toast";
import { useMyLease, usePaymentInfo } from "../hooks/use-portal";
import { paymentReference, unpaidInvoices } from "../lib/portal";

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy", "Select the text and copy it by hand.");
    }
  }

  return (
    <div className="flex min-h-12 items-center justify-between gap-3 border-b py-2 last:border-b-0">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="tabular text-sm font-semibold break-words">{value}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={`Copy ${label}`}
        onClick={() => void copy()}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

/** Where and how to pay. Rent is paid by bank transfer, there is no online payment. */
export function PayInfoView() {
  const info = usePaymentInfo();
  const { lease } = useMyLease();
  const invoices = useInvoices();
  const due = unpaidInvoices(invoices.data?.items ?? []);
  const first = due[0];
  const reference = lease ? paymentReference(lease.unitNo, first?.number) : "";

  return (
    <>
      <PageHeader
        title="Pay info"
        description="Pay your rent by bank transfer or at the rental office."
      />
      {info.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : !info.data?.bank ? (
        <Card>
          <EmptyState
            icon={Landmark}
            title="Bank details not available"
            description="The rental office has not added bank details yet. Please contact them to pay."
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Bank account">
            <CopyRow label="Bank" value={info.data.bank.bankName} />
            <CopyRow label="Account name" value={info.data.bank.accountName} />
            <CopyRow label="Account number" value={info.data.bank.accountNumber} />
            <CopyRow label="Branch" value={info.data.bank.branch} />
          </SectionCard>
          <div className="space-y-4">
            <SectionCard title="Your payment reference">
              {reference ? <CopyRow label="Write this on your transfer" value={reference} /> : null}
              <p className="mt-2 text-xs text-muted-foreground">
                The office uses the reference to match your payment to your invoice.
              </p>
              {first && (
                <p className="mt-3 rounded-xl bg-info-soft px-3 py-2 text-sm">
                  Next to pay: {first.number}, <MoneyText cents={first.balanceCents} />
                </p>
              )}
            </SectionCard>
            <SectionCard title="After you pay">
              <p className="text-sm text-muted-foreground">
                A receipt appears under Invoices once the office records your payment. This usually
                takes one working day.
              </p>
            </SectionCard>
            <SectionCard title={info.data.propertyName}>
              <div className="space-y-2 text-sm">
                <a
                  href={`tel:${info.data.contactPhone}`}
                  className="flex min-h-11 items-center gap-2 text-info"
                >
                  <Phone className="size-4" /> {info.data.contactPhone}
                </a>
                <a
                  href={`mailto:${info.data.contactEmail}`}
                  className="flex min-h-11 items-center gap-2 text-info"
                >
                  <Mail className="size-4" /> {info.data.contactEmail}
                </a>
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </>
  );
}
