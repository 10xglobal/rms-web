import { Armchair, Hammer, KeyRound, Lamp, Refrigerator, type LucideIcon } from "lucide-react";
import {
  INVENTORY_CATEGORIES,
  type Cents,
  type InventoryCategory,
  type ItemCondition,
} from "@/lib/api/types";
import type { Tone } from "@/components/ui/tones";

export const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  FURNITURE: "Furniture",
  APPLIANCE: "Appliances",
  FIXTURE: "Fixtures",
  KEY: "Keys",
  FITTING: "Fittings",
};

export const CATEGORY_ICONS: Record<InventoryCategory, LucideIcon> = {
  FURNITURE: Armchair,
  APPLIANCE: Refrigerator,
  FIXTURE: Hammer,
  KEY: KeyRound,
  FITTING: Lamp,
};

export const CATEGORY_TONES: Record<InventoryCategory, Tone> = {
  FURNITURE: "purple",
  APPLIANCE: "blue",
  FIXTURE: "teal",
  KEY: "amber",
  FITTING: "orange",
};

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  NEW: "New",
  GOOD: "Good",
  FAIR: "Fair",
  POOR: "Poor",
  DAMAGED: "Damaged",
  MISSING: "Missing",
};

export interface CategoryGroup<T> {
  category: InventoryCategory;
  label: string;
  items: T[];
}

/** Groups items by category in the fixed category order. Empty categories are left out. */
export function groupByCategory<T extends { category: InventoryCategory }>(
  items: readonly T[],
): CategoryGroup<T>[] {
  return INVENTORY_CATEGORIES.map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    items: items.filter((item) => item.category === category),
  })).filter((group) => group.items.length > 0);
}

/** Total replacement value of a list of items (quantity times unit replacement cost). */
export function replacementValueCents(
  items: readonly { quantity: number; replacementCostCents: Cents }[],
): Cents {
  return items.reduce((sum, item) => sum + item.quantity * item.replacementCostCents, 0);
}

/** Items that are not in good order (poor, damaged or missing). */
export function itemsNeedingAttention(items: readonly { condition: ItemCondition }[]): number {
  return items.filter(
    (i) => i.condition === "POOR" || i.condition === "DAMAGED" || i.condition === "MISSING",
  ).length;
}
