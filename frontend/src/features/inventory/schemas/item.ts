import { z } from "zod";
import {
  INVENTORY_CATEGORIES,
  ITEM_CONDITIONS,
  type CreateInventoryItemRequest,
  type InventoryItem,
} from "@/lib/api/types";
import { formatCentsPlain, parseMoneyToCents } from "@/lib/utils";

// Quantity and replacement cost stay strings in the form and are converted on submit.
export const itemFormSchema = z.object({
  category: z.enum(INVENTORY_CATEGORIES),
  name: z.string().trim().min(2, "Give the item a name").max(80, "Use 80 characters or fewer"),
  quantity: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number")
    .refine((v) => Number(v) >= 1, "Quantity must be at least 1"),
  condition: z.enum(ITEM_CONDITIONS),
  remarks: z.string().trim().max(200, "Use 200 characters or fewer"),
  replacementCost: z
    .string()
    .trim()
    .min(1, "Enter the replacement cost")
    .refine((v) => {
      const cents = parseMoneyToCents(v);
      return cents !== null && cents >= 0;
    }, "Enter an amount such as 12500 or 12,500.00"),
});

export type ItemFormValues = z.infer<typeof itemFormSchema>;

export const itemFormDefaults: ItemFormValues = {
  category: "FURNITURE",
  name: "",
  quantity: "1",
  condition: "GOOD",
  remarks: "",
  replacementCost: "",
};

export function itemToFormValues(item: InventoryItem): ItemFormValues {
  return {
    category: item.category,
    name: item.name,
    quantity: String(item.quantity),
    condition: item.condition,
    remarks: item.remarks ?? "",
    replacementCost: formatCentsPlain(item.replacementCostCents),
  };
}

export function toItemRequest(unitId: string, values: ItemFormValues): CreateInventoryItemRequest {
  return {
    unitId,
    category: values.category,
    name: values.name.trim(),
    quantity: Number(values.quantity),
    condition: values.condition,
    remarks: values.remarks.trim() || null,
    replacementCostCents: parseMoneyToCents(values.replacementCost) ?? 0,
  };
}
