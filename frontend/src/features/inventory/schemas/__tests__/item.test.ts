import { describe, expect, it } from "vitest";
import type { InventoryItem } from "@/lib/api/types";
import { itemFormDefaults, itemFormSchema, itemToFormValues, toItemRequest } from "../item";

const valid = { ...itemFormDefaults, name: "Sofa set", replacementCost: "150,000.00" };

describe("itemFormSchema", () => {
  it("accepts a complete item", () => {
    expect(itemFormSchema.safeParse(valid).success).toBe(true);
  });

  it("needs a name, a whole quantity of at least one and a cost", () => {
    const empty = itemFormSchema.safeParse(itemFormDefaults);
    expect(empty.success).toBe(false);
    expect(itemFormSchema.safeParse({ ...valid, quantity: "0" }).success).toBe(false);
    expect(itemFormSchema.safeParse({ ...valid, quantity: "1.5" }).success).toBe(false);
    expect(itemFormSchema.safeParse({ ...valid, replacementCost: "abc" }).success).toBe(false);
    expect(itemFormSchema.safeParse({ ...valid, replacementCost: "-5" }).success).toBe(false);
  });

  it("converts the cost to integer cents without float maths", () => {
    const request = toItemRequest("unit_1", { ...valid, replacementCost: "12,500.10" });
    expect(request.replacementCostCents).toBe(1_250_010);
    expect(toItemRequest("unit_1", valid).replacementCostCents).toBe(15_000_000);
  });

  it("trims text and turns blank remarks into null", () => {
    const request = toItemRequest("unit_1", { ...valid, name: "  Sofa  ", remarks: "   " });
    expect(request).toMatchObject({ unitId: "unit_1", name: "Sofa", remarks: null, quantity: 1 });
  });

  it("round trips an existing item into the form", () => {
    const item: InventoryItem = {
      id: "itm_1",
      unitId: "unit_1",
      unitNo: "A-101",
      category: "APPLIANCE",
      name: "Refrigerator",
      quantity: 2,
      condition: "FAIR",
      remarks: "Noisy",
      replacementCostCents: 12_000_050,
      photos: [],
    };
    const values = itemToFormValues(item);
    expect(values).toMatchObject({ quantity: "2", replacementCost: "120000.50", remarks: "Noisy" });
    expect(toItemRequest("unit_1", values).replacementCostCents).toBe(12_000_050);
  });
});
