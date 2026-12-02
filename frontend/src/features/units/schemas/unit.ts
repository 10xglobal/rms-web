import { z } from "zod";
import { UNIT_TYPES, type CreateUnitRequest, type Unit, type UnitType } from "@/lib/api/types";
import { formatCentsPlain, parseMoneyToCents } from "@/lib/utils";

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
  STUDIO: "Studio",
  ONE_BED: "1 bedroom",
  TWO_BED: "2 bedroom",
  THREE_BED: "3 bedroom",
};

/** Bedrooms that match each unit type, used to prefill the form. */
export const BEDROOMS_BY_TYPE: Record<UnitType, number> = {
  STUDIO: 0,
  ONE_BED: 1,
  TWO_BED: 2,
  THREE_BED: 3,
};

// Number fields are kept as strings in the form so the inputs stay controlled by the browser.
const wholeNumber = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${label}`)
    .regex(/^\d+$/, `${label} must be a whole number`)
    .refine((v) => Number(v) >= min && Number(v) <= max, `${label} must be ${min} to ${max}`);

export const unitFormSchema = z.object({
  propertyId: z.string().min(1, "Choose a property"),
  unitNo: z.string().trim().min(1, "Enter the unit number").max(12, "Use 12 characters or fewer"),
  type: z.enum(UNIT_TYPES),
  floor: wholeNumber("the floor", 0, 60),
  bedrooms: wholeNumber("the bedrooms", 0, 10),
  sizeSqft: z
    .string()
    .trim()
    .min(1, "Enter the size")
    .regex(/^\d+(\.\d{1,2})?$/, "Enter the size in square feet")
    .refine((v) => Number(v) > 0, "Size must be greater than zero"),
  baseRent: z
    .string()
    .trim()
    .min(1, "Enter the monthly rent")
    .refine((v) => {
      const cents = parseMoneyToCents(v);
      return cents !== null && cents > 0;
    }, "Enter a valid amount greater than zero"),
});

export type UnitFormValues = z.infer<typeof unitFormSchema>;

export function unitFormDefaults(propertyId: string, unit?: Unit): UnitFormValues {
  if (!unit) {
    return {
      propertyId,
      unitNo: "",
      type: "ONE_BED",
      floor: "",
      bedrooms: "1",
      sizeSqft: "",
      baseRent: "",
    };
  }
  return {
    propertyId: unit.propertyId,
    unitNo: unit.unitNo,
    type: unit.type,
    floor: String(unit.floor),
    bedrooms: String(unit.bedrooms),
    sizeSqft: String(unit.sizeSqft),
    baseRent: formatCentsPlain(unit.baseRentCents),
  };
}

export function toCreateUnitRequest(values: UnitFormValues): CreateUnitRequest {
  return {
    propertyId: values.propertyId,
    unitNo: values.unitNo.trim(),
    type: values.type,
    floor: Number(values.floor),
    bedrooms: Number(values.bedrooms),
    sizeSqft: Number(values.sizeSqft),
    baseRentCents: parseMoneyToCents(values.baseRent) ?? 0,
  };
}
