"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { DateText } from "@/components/common/date-text";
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
import { errorMessage, type Penalty } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useWaivePenalty } from "../hooks/use-penalties";
import { penaltyOutstanding } from "../lib/summary";

export const MIN_REASON_LENGTH = 5;

/** Waive a penalty. Super Admin only, and a reason is required (it goes to the audit log). */
export function WaivePenaltyDialog({
  penalty,
  onClose,
}: {
  penalty: Penalty | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  if (user?.role !== "SUPER_ADMIN") return null;
  return (
    <Dialog open={penalty !== null} onOpenChange={(next) => !next && onClose()}>
      {penalty && <WaiveForm key={penalty.id} penalty={penalty} onClose={onClose} />}
    </Dialog>
  );
}

function WaiveForm({ penalty, onClose }: { penalty: Penalty; onClose: () => void }) {
  const waive = useWaivePenalty();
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
      await waive.mutateAsync({ id: penalty.id, body: { reason: trimmed } });
      toast.success("Penalty waived", "It no longer counts against the tenant.");
      onClose();
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <DialogContent className="md:max-w-md">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>Waive penalty</DialogTitle>
          <DialogDescription>
            Forgives what is still owed on this penalty. The reason is stored in the audit log and
            this cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted p-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Invoice</dt>
            <dd className="font-medium">{penalty.invoiceNumber}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Charged on</dt>
            <dd className="font-medium">
              <DateText value={penalty.date} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Tenant</dt>
            <dd className="font-medium">
              {penalty.tenantName}, unit {penalty.unitNo}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Amount to waive</dt>
            <dd className="font-semibold text-danger-strong">
              <MoneyText cents={penaltyOutstanding(penalty)} />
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
          label="Reason"
          htmlFor="waive-reason"
          required
          error={touched ? reasonError : undefined}
        >
          <Textarea
            id="waive-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="For example: Bank delay confirmed by the tenant's statement"
            aria-invalid={touched && !!reasonError}
          />
        </FormField>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={waive.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={waive.isPending}>
            {waive.isPending && <Loader2 className="animate-spin" />}
            Waive penalty
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
