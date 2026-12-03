"use client";

import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, type InspectionDetail, type InspectionType } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { toIsoDate } from "@/lib/utils/date";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useCreateInspection } from "../hooks/use-inventory";
import { INSPECTION_TYPE_SHORT } from "../lib/inspections";
import {
  inspectionFormSchema,
  toInspectionRequest,
  type InspectionFormValues,
} from "../schemas/inspection";

export interface InspectionFormDialogProps {
  open: boolean;
  onClose: () => void;
  defaultType?: InspectionType;
  defaultLeaseId?: string;
  /** Locks the type, for example when starting a move-out from the settlement screen. */
  lockType?: boolean;
  onCreated?: (inspection: InspectionDetail) => void;
}

const TYPES: InspectionType[] = ["MOVE_IN", "MOVE_OUT"];

/** Start a move-in or move-out inspection. The unit inventory becomes the checklist. */
export function InspectionFormDialog({
  open,
  onClose,
  defaultType = "MOVE_IN",
  defaultLeaseId = "",
  lockType = false,
  onCreated,
}: InspectionFormDialogProps) {
  const leases = useLeases();
  const createInspection = useCreateInspection();
  const {
    register,
    handleSubmit,
    reset,
    control,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<InspectionFormValues>({
    resolver: zodResolver(inspectionFormSchema),
    defaultValues: {
      type: defaultType,
      leaseId: defaultLeaseId,
      date: toIsoDate(new Date()),
      notes: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      type: defaultType,
      leaseId: defaultLeaseId,
      date: toIsoDate(new Date()),
      notes: "",
    });
  }, [open, defaultType, defaultLeaseId, reset]);

  const type = watch("type");
  const options = useMemo(
    () =>
      (leases.data?.items ?? []).filter((l) =>
        type === "MOVE_IN" ? l.status === "ACTIVE" : l.status === "MOVE_OUT",
      ),
    [leases.data, type],
  );

  async function onSubmit(values: InspectionFormValues) {
    try {
      const created = await createInspection.mutateAsync(toInspectionRequest(values));
      toast.success(
        `${INSPECTION_TYPE_SHORT[created.type]} inspection started`,
        `Unit ${created.unitNo} checklist is ready.`,
      );
      onClose();
      onCreated?.(created);
    } catch (error) {
      if (!applyFieldErrors(error, setError))
        toast.error("Inspection not started", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>New inspection</DialogTitle>
          <DialogDescription>
            The unit inventory becomes the checklist. A move-out starts from what the move-in found.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Type</p>
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <div
                  role="radiogroup"
                  aria-label="Inspection type"
                  className="grid grid-cols-2 gap-2"
                >
                  {TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={field.value === t}
                      disabled={lockType && field.value !== t}
                      onClick={() => {
                        field.onChange(t);
                        setValue("leaseId", "");
                      }}
                      className={cn(
                        "min-h-11 rounded-xl border px-3 text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-50",
                        field.value === t
                          ? "border-info bg-info-soft text-info-strong"
                          : "bg-card text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {INSPECTION_TYPE_SHORT[t]}
                    </button>
                  ))}
                </div>
              )}
            />
          </div>
          <FormField
            label="Lease"
            htmlFor="inspection-lease"
            error={errors.leaseId?.message}
            hint={
              options.length === 0 && !leases.isLoading
                ? type === "MOVE_IN"
                  ? "There are no active leases to inspect."
                  : "No lease is moving out. Terminate a lease first."
                : undefined
            }
            required
          >
            <NativeSelect
              key={`${type}-${options.length}`}
              id="inspection-lease"
              aria-invalid={!!errors.leaseId}
              {...register("leaseId")}
            >
              <option value="">Choose a lease</option>
              {options.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.unitNo}, {l.tenantName}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Date" htmlFor="inspection-date" error={errors.date?.message} required>
            <Input
              id="inspection-date"
              type="date"
              aria-invalid={!!errors.date}
              {...register("date")}
            />
          </FormField>
          <FormField label="Notes" htmlFor="inspection-notes" error={errors.notes?.message}>
            <Textarea
              id="inspection-notes"
              rows={2}
              placeholder="Meter readings, who is present"
              {...register("notes")}
            />
          </FormField>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Start inspection
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
