"use client";

import { useEffect, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, UNIT_TYPES, type Unit, type UnitStatus } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { useCreateUnit, useProperties, useUpdateUnit } from "../hooks/use-units";
import {
  BEDROOMS_BY_TYPE,
  UNIT_TYPE_LABELS,
  toCreateUnitRequest,
  unitFormDefaults,
  unitFormSchema,
  type UnitFormValues,
} from "../schemas/unit";

export interface UnitFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass a unit to edit it, leave empty to create one. */
  unit?: Unit;
  onSaved?: (unit: Unit) => void;
}

/** Create and edit form for a unit. A bottom sheet on phones, a centred dialog from md. */
export function UnitFormDialog({ open, onOpenChange, unit, onSaved }: UnitFormDialogProps) {
  const properties = useProperties();
  const createUnit = useCreateUnit();
  const updateUnit = useUpdateUnit();
  const [status, setStatus] = useState<UnitStatus>(unit?.status ?? "VACANT");
  const firstProperty = properties.data?.items[0]?.id ?? "";

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<UnitFormValues>({
    resolver: zodResolver(unitFormSchema),
    defaultValues: unitFormDefaults(firstProperty, unit),
  });

  // Reset whenever the sheet opens, so a cancelled edit never leaks into the next one.
  useEffect(() => {
    if (!open) return;
    reset(unitFormDefaults(unit?.propertyId ?? firstProperty, unit));
    setStatus(unit?.status ?? "VACANT");
  }, [open, unit, firstProperty, reset]);

  async function onSubmit(values: UnitFormValues) {
    const body = toCreateUnitRequest(values);
    try {
      const saved = unit
        ? await updateUnit.mutateAsync({
            id: unit.id,
            body: { ...body, ...(!unit.currentLeaseId ? { status } : {}) },
          })
        : await createUnit.mutateAsync(body);
      toast.success(unit ? "Unit updated" : "Unit created", `Unit ${saved.unitNo} is saved.`);
      onOpenChange(false);
      onSaved?.(saved);
    } catch (error) {
      const shown = applyFieldErrors(error, setError, { baseRentCents: "baseRent" });
      if (!shown) toast.error("Unit not saved", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent className="md:max-w-xl">
        <DialogHeader>
          <DialogTitle>{unit ? `Edit unit ${unit.unitNo}` : "New unit"}</DialogTitle>
          <DialogDescription>
            {unit ? "Update the details of this unit." : "Add a unit to the housing complex."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              label="Property"
              htmlFor="unit-property"
              error={errors.propertyId?.message}
              required
              className="md:col-span-2"
            >
              <NativeSelect id="unit-property" {...register("propertyId")}>
                <option value="">Choose a property</option>
                {properties.data?.items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField
              label="Unit number"
              htmlFor="unit-no"
              error={errors.unitNo?.message}
              required
            >
              <Input
                id="unit-no"
                placeholder="A-101"
                autoCapitalize="characters"
                aria-invalid={!!errors.unitNo}
                {...register("unitNo")}
              />
            </FormField>
            <FormField label="Type" htmlFor="unit-type" error={errors.type?.message} required>
              <NativeSelect
                id="unit-type"
                {...register("type", {
                  onChange: (e) => {
                    // Follow the type with the matching bedroom count until the user edits it.
                    if (!dirtyFields.bedrooms) {
                      setValue(
                        "bedrooms",
                        String(BEDROOMS_BY_TYPE[e.target.value as keyof typeof BEDROOMS_BY_TYPE]),
                      );
                    }
                  },
                })}
              >
                {UNIT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {UNIT_TYPE_LABELS[type]}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Floor" htmlFor="unit-floor" error={errors.floor?.message} required>
              <Input
                id="unit-floor"
                type="text"
                inputMode="numeric"
                aria-invalid={!!errors.floor}
                {...register("floor")}
              />
            </FormField>
            <FormField
              label="Bedrooms"
              htmlFor="unit-bedrooms"
              error={errors.bedrooms?.message}
              required
            >
              <Input
                id="unit-bedrooms"
                type="text"
                inputMode="numeric"
                aria-invalid={!!errors.bedrooms}
                {...register("bedrooms")}
              />
            </FormField>
            <FormField
              label="Size (sq ft)"
              htmlFor="unit-size"
              error={errors.sizeSqft?.message}
              required
            >
              <Input
                id="unit-size"
                type="text"
                inputMode="decimal"
                aria-invalid={!!errors.sizeSqft}
                {...register("sizeSqft")}
              />
            </FormField>
            <FormField
              label="Monthly rent"
              htmlFor="unit-rent"
              error={errors.baseRent?.message}
              hint="The advertised rent. Each lease holds its own agreed rent."
              required
            >
              <MoneyInput
                id="unit-rent"
                aria-invalid={!!errors.baseRent}
                {...register("baseRent")}
              />
            </FormField>
            {unit && !unit.currentLeaseId && (
              <FormField label="Status" htmlFor="unit-status" className="md:col-span-2">
                <NativeSelect
                  id="unit-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as UnitStatus)}
                >
                  <option value="VACANT">Vacant</option>
                  <option value="MAINTENANCE">Under maintenance</option>
                </NativeSelect>
              </FormField>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {unit ? "Save changes" : "Create unit"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
