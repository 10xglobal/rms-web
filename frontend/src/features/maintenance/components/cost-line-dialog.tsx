"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Hammer, Loader2, Package } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormField } from "@/components/common/form-field";
import { MoneyInput } from "@/components/common/money-input";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { COST_LINE_TYPES, errorMessage, type Id } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { cn, parseMoneyToCents } from "@/lib/utils";
import { useAddCostLine } from "../hooks/use-maintenance";
import { COST_TYPE_LABELS, lineTotalCents } from "../lib/jobs";
import {
  costLineFormDefaults,
  costLineFormSchema,
  toCostLineRequest,
  type CostLineFormValues,
} from "../schemas/job";

const TYPE_ICONS = { LABOUR: Hammer, MATERIAL: Package } as const;

/** Add a labour or material line to a job. A bottom sheet on phones. */
export function CostLineDialog({
  jobId,
  open,
  onClose,
}: {
  jobId: Id;
  open: boolean;
  onClose: () => void;
}) {
  const addLine = useAddCostLine();
  const {
    register,
    handleSubmit,
    reset,
    control,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CostLineFormValues>({
    resolver: zodResolver(costLineFormSchema),
    defaultValues: costLineFormDefaults,
  });

  useEffect(() => {
    if (open) reset(costLineFormDefaults);
  }, [open, reset]);

  const quantity = Number(watch("quantity"));
  const unitCents = parseMoneyToCents(watch("unitCost") ?? "");
  const preview =
    Number.isFinite(quantity) && quantity > 0 && unitCents !== null && unitCents > 0
      ? lineTotalCents(quantity, unitCents)
      : null;

  async function onSubmit(values: CostLineFormValues) {
    try {
      await addLine.mutateAsync({ id: jobId, body: toCostLineRequest(values) });
      toast.success("Cost line added", "The job total is updated.");
      onClose();
    } catch (error) {
      const shown = applyFieldErrors(error, setError, { unitCostCents: "unitCost" });
      if (!shown) toast.error("Cost line not saved", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>Add cost line</DialogTitle>
          <DialogDescription>Record labour or material used on this job.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-2">
                {COST_LINE_TYPES.map((type) => {
                  const Icon = TYPE_ICONS[type];
                  const active = field.value === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => field.onChange(type)}
                      className={cn(
                        "flex min-h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                        active
                          ? "border-info bg-info-soft text-info-strong"
                          : "border-input bg-card text-muted-foreground",
                      )}
                    >
                      <Icon className="size-4" />
                      {COST_TYPE_LABELS[type]}
                    </button>
                  );
                })}
              </div>
            )}
          />
          <FormField
            label="Description"
            htmlFor="cost-description"
            error={errors.description?.message}
            required
          >
            <Input
              id="cost-description"
              placeholder="Plumber call out"
              autoComplete="off"
              aria-invalid={!!errors.description}
              {...register("description")}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField
              label="Quantity"
              htmlFor="cost-quantity"
              error={errors.quantity?.message}
              required
            >
              <Input
                id="cost-quantity"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={!!errors.quantity}
                {...register("quantity")}
              />
            </FormField>
            <FormField
              label="Unit cost"
              htmlFor="cost-unit"
              error={errors.unitCost?.message}
              required
            >
              <MoneyInput
                id="cost-unit"
                aria-invalid={!!errors.unitCost}
                {...register("unitCost")}
              />
            </FormField>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3 text-sm">
            <span className="text-muted-foreground">Line total</span>
            <span className="font-semibold">
              {preview === null ? "-" : <MoneyText cents={preview} />}
            </span>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Add line
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
