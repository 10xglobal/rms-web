"use client";

import { useEffect } from "react";
import { addYears, format, parseISO } from "date-fns";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { errorMessage, type Lease } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { formatCentsPlain, formatDate, parseMoneyToCents, toIsoDate } from "@/lib/utils";
import { useRenewLease, useTerminateLease } from "../hooks/use-leases";
import {
  renewLeaseSchema,
  terminateLeaseSchema,
  type RenewLeaseValues,
  type TerminateLeaseValues,
} from "../schemas/lease";

interface ActionDialogProps {
  lease: Lease;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function renewDefaults(lease: Lease): RenewLeaseValues {
  return {
    endDate: format(addYears(parseISO(lease.endDate), 1), "yyyy-MM-dd"),
    monthlyRent: formatCentsPlain(lease.monthlyRentCents),
  };
}

/** Extends the lease end date, optionally with a new monthly rent. */
export function RenewLeaseDialog({ lease, open, onOpenChange }: ActionDialogProps) {
  const renew = useRenewLease();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RenewLeaseValues>({
    resolver: zodResolver(renewLeaseSchema(lease.endDate)),
    defaultValues: renewDefaults(lease),
  });

  useEffect(() => {
    if (open) reset(renewDefaults(lease));
  }, [open, lease, reset]);

  async function onSubmit(values: RenewLeaseValues) {
    const rent = values.monthlyRent === "" ? undefined : parseMoneyToCents(values.monthlyRent);
    try {
      const renewed = await renew.mutateAsync({
        id: lease.id,
        body: {
          endDate: values.endDate,
          // Only send a rent when it actually changes, so the current rent stays the default.
          ...(rent !== undefined && rent !== null && rent !== lease.monthlyRentCents
            ? { monthlyRentCents: rent }
            : {}),
        },
      });
      toast.success("Lease renewed", `The lease now runs until ${formatDate(renewed.endDate)}.`);
      onOpenChange(false);
    } catch (error) {
      if (!applyFieldErrors(error, setError, { monthlyRentCents: "monthlyRent" })) {
        toast.error("Lease not updated", errorMessage(error));
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Renew lease</DialogTitle>
          <DialogDescription>
            Unit {lease.unitNo} currently ends on {formatDate(lease.endDate)}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField
            label="New end date"
            htmlFor="renew-end"
            error={errors.endDate?.message}
            required
          >
            <Input
              id="renew-end"
              type="date"
              aria-invalid={!!errors.endDate}
              {...register("endDate")}
            />
          </FormField>
          <FormField
            label="Monthly rent"
            htmlFor="renew-rent"
            error={errors.monthlyRent?.message}
            hint="Keep the current rent or enter the renewed rent."
          >
            <MoneyInput
              id="renew-rent"
              aria-invalid={!!errors.monthlyRent}
              {...register("monthlyRent")}
            />
          </FormField>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Renew lease
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Starts the move out: the lease moves to "Moving out" and the settlement follows. */
export function TerminateLeaseDialog({ lease, open, onOpenChange }: ActionDialogProps) {
  const terminate = useTerminateLease();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TerminateLeaseValues>({
    resolver: zodResolver(terminateLeaseSchema),
    defaultValues: { moveOutDate: toIsoDate(new Date()), reason: "" },
  });

  useEffect(() => {
    if (open) reset({ moveOutDate: toIsoDate(new Date()), reason: "" });
  }, [open, reset]);

  async function onSubmit(values: TerminateLeaseValues) {
    try {
      await terminate.mutateAsync({ id: lease.id, body: values });
      toast.success("Move out started", `Unit ${lease.unitNo} is now moving out.`);
      onOpenChange(false);
    } catch (error) {
      if (!applyFieldErrors(error, setError)) toast.error("Lease not updated", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Terminate lease</DialogTitle>
          <DialogDescription>
            {lease.tenantName} will start moving out of unit {lease.unitNo}. The move out inspection
            and deposit settlement follow.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField
            label="Move out date"
            htmlFor="terminate-date"
            error={errors.moveOutDate?.message}
            required
          >
            <Input
              id="terminate-date"
              type="date"
              aria-invalid={!!errors.moveOutDate}
              {...register("moveOutDate")}
            />
          </FormField>
          <FormField
            label="Reason"
            htmlFor="terminate-reason"
            error={errors.reason?.message}
            required
          >
            <Textarea
              id="terminate-reason"
              rows={3}
              placeholder="For example: tenant is relocating"
              aria-invalid={!!errors.reason}
              {...register("reason")}
            />
          </FormField>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Terminate lease
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
