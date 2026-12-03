"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormField } from "@/components/common/form-field";
import { MoneyInput } from "@/components/common/money-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, type Invoice } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { parseMoneyToCents, toIsoDate } from "@/lib/utils";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useCreateInvoice } from "../hooks/use-invoices";
import { INVOICE_TYPE_LABELS } from "../lib/labels";
import { createInvoiceSchema, type CreateInvoiceValues } from "../schemas/invoice";

export interface CreateInvoiceDialogProps {
  open: boolean;
  initialLeaseId?: string;
  onClose: () => void;
  onCreated: (invoice: Invoice) => void;
}

/** Manual invoice creation (for example a one off charge). A bottom sheet on phones. */
export function CreateInvoiceDialog({ open, ...props }: CreateInvoiceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && props.onClose()}>
      {open && <InvoiceForm {...props} />}
    </Dialog>
  );
}

function InvoiceForm({
  initialLeaseId,
  onClose,
  onCreated,
}: Omit<CreateInvoiceDialogProps, "open">) {
  const today = toIsoDate(new Date());
  const leases = useLeases();
  const create = useCreateInvoice();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const liveLeases = useMemo(
    () =>
      (leases.data?.items ?? [])
        .filter((l) => l.status === "ACTIVE" || l.status === "MOVE_OUT" || l.status === "EXPIRED")
        .sort((a, b) => a.unitNo.localeCompare(b.unitNo, undefined, { numeric: true })),
    [leases.data],
  );

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateInvoiceValues>({
    resolver: zodResolver(createInvoiceSchema),
    defaultValues: {
      leaseId: initialLeaseId ?? "",
      type: "MAINTENANCE",
      description: "",
      amount: "",
      issueDate: today,
      dueDate: today,
      period: today.slice(0, 7),
    },
  });
  const type = watch("type");

  async function onSubmit(values: CreateInvoiceValues) {
    setSubmitError(null);
    try {
      const invoice = await create.mutateAsync({
        leaseId: values.leaseId,
        type: values.type,
        description: values.description,
        amountCents: parseMoneyToCents(values.amount) ?? 0,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        period: values.type === "RENT" ? values.period : null,
      });
      toast.success("Invoice created", `Invoice ${invoice.number} was added.`);
      onCreated(invoice);
    } catch (error) {
      if (!applyFieldErrors(error, setError, { amountCents: "amount" })) {
        setSubmitError(errorMessage(error));
      }
    }
  }

  return (
    <DialogContent className="md:max-w-lg">
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>New invoice</DialogTitle>
          <DialogDescription>Create a one off invoice for a lease.</DialogDescription>
        </DialogHeader>
        {submitError && (
          <p
            role="alert"
            className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-strong"
          >
            {submitError}
          </p>
        )}
        <FormField label="Lease" htmlFor="inv-lease" error={errors.leaseId?.message} required>
          <NativeSelect id="inv-lease" aria-invalid={!!errors.leaseId} {...register("leaseId")}>
            <option value="">{leases.isLoading ? "Loading leases..." : "Choose a lease"}</option>
            {liveLeases.map((l) => (
              <option key={l.id} value={l.id}>
                Unit {l.unitNo}, {l.tenantName}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Type" htmlFor="inv-type" error={errors.type?.message} required>
          <NativeSelect id="inv-type" {...register("type")}>
            {Object.entries(INVOICE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        {type === "RENT" && (
          <FormField
            label="Billing month"
            htmlFor="inv-period"
            error={errors.period?.message}
            required
          >
            <Input id="inv-period" type="month" {...register("period")} />
          </FormField>
        )}
        <FormField
          label="Description"
          htmlFor="inv-desc"
          error={errors.description?.message}
          required
        >
          <Textarea
            id="inv-desc"
            rows={2}
            placeholder="For example: Door lock replacement"
            aria-invalid={!!errors.description}
            {...register("description")}
          />
        </FormField>
        <FormField label="Amount" htmlFor="inv-amount" error={errors.amount?.message} required>
          <MoneyInput id="inv-amount" aria-invalid={!!errors.amount} {...register("amount")} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Issue date"
            htmlFor="inv-issue"
            error={errors.issueDate?.message}
            required
          >
            <Input id="inv-issue" type="date" {...register("issueDate")} />
          </FormField>
          <FormField label="Due date" htmlFor="inv-due" error={errors.dueDate?.message} required>
            <Input id="inv-due" type="date" {...register("dueDate")} />
          </FormField>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            Create invoice
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
