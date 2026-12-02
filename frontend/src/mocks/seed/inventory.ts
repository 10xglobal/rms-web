import type {
  CreateInventoryItemRequest,
  InventoryCategory,
  ItemCondition,
  Unit,
} from "@/lib/api/types";
import type { Rng } from "../util/rng";

interface ItemSpec {
  category: InventoryCategory;
  name: string;
  quantity: number;
  /** Replacement cost in rupees per unit. */
  costRupees: number;
}

function specsFor(unit: Pick<Unit, "bedrooms" | "type">): ItemSpec[] {
  const beds = Math.max(1, unit.bedrooms);
  const bathrooms = unit.bedrooms >= 2 ? 2 : 1;
  const specs: ItemSpec[] = [
    { category: "KEY", name: "Main door key", quantity: 3, costRupees: 1500 },
    { category: "KEY", name: "Mailbox key", quantity: 1, costRupees: 500 },
    { category: "FIXTURE", name: "Ceiling fan", quantity: beds + 1, costRupees: 14000 },
    { category: "FITTING", name: "LED light fittings", quantity: 4 + 2 * beds, costRupees: 2500 },
    { category: "FITTING", name: "Curtain rods and rings", quantity: beds + 1, costRupees: 6000 },
    { category: "FIXTURE", name: "Kitchen sink with tap", quantity: 1, costRupees: 28000 },
    {
      category: "FIXTURE",
      name: "Bathroom set (WC, basin, shower)",
      quantity: bathrooms,
      costRupees: 85000,
    },
    { category: "APPLIANCE", name: "Water heater (geyser)", quantity: 1, costRupees: 45000 },
    { category: "APPLIANCE", name: "Refrigerator", quantity: 1, costRupees: 120000 },
    { category: "APPLIANCE", name: "Gas cooker with regulator", quantity: 1, costRupees: 38000 },
    { category: "APPLIANCE", name: "Air conditioner (split)", quantity: beds, costRupees: 165000 },
    { category: "FURNITURE", name: "Bed with mattress", quantity: beds, costRupees: 95000 },
    { category: "FURNITURE", name: "Wardrobe", quantity: beds, costRupees: 70000 },
  ];
  if (unit.type !== "STUDIO") {
    specs.push({
      category: "FURNITURE",
      name: "Sofa set (3+1+1)",
      quantity: 1,
      costRupees: 150000,
    });
  }
  if (unit.bedrooms >= 2) {
    specs.push(
      { category: "FURNITURE", name: "Dining table with chairs", quantity: 1, costRupees: 110000 },
      { category: "APPLIANCE", name: "Washing machine", quantity: 1, costRupees: 95000 },
    );
  }
  return specs;
}

const REMARKS = [
  "Minor scratches on surface",
  "Serviced in 2025",
  "Replaced after previous tenant",
  "Slight wear at edges",
  "Working, noisy at high speed",
];

function pickCondition(rng: Rng): ItemCondition {
  const roll = rng.next();
  if (roll < 0.25) return "NEW";
  if (roll < 0.8) return "GOOD";
  if (roll < 0.95) return "FAIR";
  return "POOR";
}

/** Inventory list for one unit, as create requests. */
export function inventoryFor(
  unit: Pick<Unit, "id" | "bedrooms" | "type">,
  rng: Rng,
): CreateInventoryItemRequest[] {
  return specsFor(unit).map((spec) => {
    const condition = pickCondition(rng);
    return {
      unitId: unit.id,
      category: spec.category,
      name: spec.name,
      quantity: spec.quantity,
      condition,
      remarks:
        condition === "FAIR" || condition === "POOR" || rng.chance(0.1) ? rng.pick(REMARKS) : null,
      replacementCostCents: spec.costRupees * 100,
    };
  });
}
