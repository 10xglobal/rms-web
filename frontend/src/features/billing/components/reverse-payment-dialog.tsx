"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormField } from "@/components/common/form-field";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, type Payment, type ReversalReasonType } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useReversePayment } from "../hooks/use-payments";

export const MIN_REASON_LENGTH = 5;

const REASON_TYPES: { value: ReversalReasonType; label: string; hint: string }[] = [
  { value: "MISTAKE", label: "Recorded by mistake", hint: "No penalties are added." },
  {
    value: "CHEQUE_BOUNCED",
    label: "Cheque bounced",
    hint: "Late penalties are added for the days the invoice looked paid.",
  },
  { value: "OTHER", label: "Other", hint: "No penalties are added." },
];

/**
 * Reverse a payment. Super Admin and Accountant only, and a reason is required (it goes to the
 * audit log). Opens as a bottom sheet on phones.
 */
export function ReversePaymentDialog({
  payment,
  receiptNumber,
  onClose,
}: {
  payment: Payment | null;
  receiptNumber?: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  if (user?.role !== "SUPER_ADMIN" && user?.role !== "ACCOUNTANT") return null;
  return (
    <Dialog open={payment !== null} onOpenChange={(next) => !next && onClose()}>
      {payment && (
        <ReverseForm
          key={payment.id}
          payment={payment}
          receiptNumber={receiptNumber}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

function ReverseForm({
  payment,
  receiptNumber,
  onClose,
}: {
  payment: Payment;
  receiptNumber?: string;
  onClose: () => void;
}) {
  const reverse = useReversePayment();
  const [reasonType, setReasonType] = useState<ReversalReasonType>("MISTAKE");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const trimmed = reason.trim();
  const reasonError =
    trimmed.length < MIN_REASON_LENGTH
      ? `Give a reason of at least ${MIN_REASON_LENGTH} characters`
      : undefined;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (reasonError) return;
    setServerError(null);
    try {
      await reverse.mutateAsync({ id: payment.id, body: { reasonType, reason: trimmed } });
      toast.success("Payment reversed", "The invoices it paid are unpaid again.");
      onClose();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <DialogContent className="md:max-w-md">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>Reverse payment</DialogTitle>
          <DialogDescription>
            Voids the receipt, puts the amount back on what it paid, and adds a reversal to the
            ledger. The reason is stored in the audit log and this cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted p-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Tenant</dt>
            <dd className="font-medium">
              {payment.tenantName}, unit {payment.unitNo}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Receipt</dt>
            <dd className="font-medium">{receiptNumber ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Amount to reverse</dt>
            <dd className="font-semibold text-danger-strong">
              <MoneyText cents={payment.amountCents} />
            </dd>
          </div>
        </dl>
        {serverError && (
          <p
            role="alert"
            className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-strong"
          >
            {serverError}
          </p>
        )}
        <FormField
          label="Reason type"
          htmlFor="reverse-type"
          required
          hint={REASON_TYPES.find((r) => r.value === reasonType)?.hint}
        >
          <NativeSelect
            id="reverse-type"
            value={reasonType}
            onChange={(e) => setReasonType(e.target.value as ReversalReasonType)}
          >
            {REASON_TYPES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          label="Details"
          htmlFor="reverse-reason"
          required
          error={touched ? reasonError : undefined}
        >
          <Textarea
            id="reverse-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: Cheque bounced, bank notice received"
            aria-invalid={touched && !!reasonError}
          />
        </FormField>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={reverse.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={reverse.isPending}>
            {reverse.isPending && <Loader2 className="animate-spin" />}
            Reverse payment
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
