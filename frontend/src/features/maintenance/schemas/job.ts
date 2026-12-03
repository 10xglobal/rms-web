import { z } from "zod";
import {
  COST_LINE_TYPES,
  MAINTENANCE_PRIORITIES,
  type CreateCostLineRequest,
  type CreateMaintenanceJobRequest,
} from "@/lib/api/types";
import { parseMoneyToCents } from "@/lib/utils";

export const jobFormSchema = z.object({
  unitId: z.string().min(1, "Choose a unit"),
  title: z
    .string()
    .trim()
    .min(3, "Give the job a short title")
    .max(80, "Use 80 characters or fewer"),
  description: z.string().trim().min(3, "Describe the problem"),
  priority: z.enum(MAINTENANCE_PRIORITIES),
  /** User id, or an empty string to leave the job unassigned. */
  assignedToId: z.string(),
  chargeableToTenant: z.boolean(),
});

export type JobFormValues = z.infer<typeof jobFormSchema>;

export const jobFormDefaults: JobFormValues = {
  unitId: "",
  title: "",
  description: "",
  priority: "MEDIUM",
  assignedToId: "",
  chargeableToTenant: false,
};

export function toCreateJobRequest(values: JobFormValues): CreateMaintenanceJobRequest {
  return {
    unitId: values.unitId,
    title: values.title.trim(),
    description: values.description.trim(),
    priority: values.priority,
    chargeableToTenant: values.chargeableToTenant,
    assignedToId: values.assignedToId || null,
  };
}

// Quantity and unit cost stay strings in the form. Quantity allows two decimals (1.5 hours).
export const costLineFormSchema = z.object({
  type: z.enum(COST_LINE_TYPES),
  description: z.string().trim().min(2, "Describe the work or the item"),
  quantity: z
    .string()
    .trim()
    .min(1, "Enter the quantity")
    .regex(/^\d+(\.\d{1,2})?$/, "Use a number such as 2 or 1.5")
    .refine((v) => Number(v) > 0, "Quantity must be above zero"),
  unitCost: z
    .string()
    .trim()
    .min(1, "Enter the unit cost")
    .refine((v) => {
      const cents = parseMoneyToCents(v);
      return cents !== null && cents > 0;
    }, "Enter an amount above zero"),
});

export type CostLineFormValues = z.infer<typeof costLineFormSchema>;

export const costLineFormDefaults: CostLineFormValues = {
  type: "LABOUR",
  description: "",
  quantity: "1",
  unitCost: "",
};

export function toCostLineRequest(values: CostLineFormValues): CreateCostLineRequest {
  return {
    type: values.type,
    description: values.description.trim(),
    quantity: Number(values.quantity),
    unitCostCents: parseMoneyToCents(values.unitCost) ?? 0,
  };
}
