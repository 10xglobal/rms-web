import { z } from "zod";
import { ID_TYPES, type CreateTenantRequest, type IdType, type Tenant } from "@/lib/api/types";

export const ID_TYPE_LABELS: Record<IdType, string> = {
  NIC: "National ID (NIC)",
  PASSPORT: "Passport",
};

/** Old NIC: 9 digits and V or X. New NIC: 12 digits. */
const NIC_PATTERN = /^(\d{9}[VvXx]|\d{12})$/;
/** Passports are 6 to 9 letters and digits. */
const PASSPORT_PATTERN = /^[A-Za-z0-9]{6,9}$/;

/** Removes the spaces, dashes and brackets people type into phone numbers. */
export function normalizePhone(value: string): string {
  return value.replace(/[\s\-()]/g, "");
}

/** Local mobile or landline (0 and 9 digits) or an international number (+ and 9 to 15 digits). */
export function isValidPhone(value: string): boolean {
  return /^(0\d{9}|\+\d{9,15})$/.test(normalizePhone(value));
}

const phoneField = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${label}`)
    .refine(isValidPhone, "Enter a valid number, for example +94 77 123 4567");

export const tenantFormSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter the full name"),
    idType: z.enum(ID_TYPES),
    idNumber: z.string().trim().min(1, "Enter the ID number"),
    phone: phoneField("a phone number"),
    email: z
      .string()
      .trim()
      .min(1, "Enter an email address")
      .pipe(z.email("Enter a valid email address")),
    /** Empty when the tenant has no WhatsApp number. */
    whatsapp: z
      .string()
      .trim()
      .refine(
        (v) => v === "" || isValidPhone(v),
        "Enter a valid number, for example +94 77 123 4567",
      ),
    address: z.string().trim(),
    emergencyName: z.string().trim().min(2, "Enter the contact name"),
    emergencyPhone: phoneField("the contact phone number"),
    emergencyRelationship: z.string().trim().min(2, "Enter the relationship, for example Spouse"),
  })
  .superRefine((value, ctx) => {
    const id = value.idNumber.replace(/\s/g, "");
    if (!id) return;
    if (value.idType === "NIC" && !NIC_PATTERN.test(id)) {
      ctx.addIssue({
        code: "custom",
        path: ["idNumber"],
        message: "Enter 9 digits and V or X, or a 12 digit NIC",
      });
    }
    if (value.idType === "PASSPORT" && !PASSPORT_PATTERN.test(id)) {
      ctx.addIssue({
        code: "custom",
        path: ["idNumber"],
        message: "Enter 6 to 9 letters and digits",
      });
    }
  });

export type TenantFormValues = z.infer<typeof tenantFormSchema>;

export function tenantFormDefaults(tenant?: Tenant): TenantFormValues {
  return {
    fullName: tenant?.fullName ?? "",
    idType: tenant?.idType ?? "NIC",
    idNumber: tenant?.idNumber ?? "",
    phone: tenant?.phone ?? "",
    email: tenant?.email ?? "",
    whatsapp: tenant?.whatsapp ?? "",
    address: tenant?.address ?? "",
    emergencyName: tenant?.emergencyContact.name ?? "",
    emergencyPhone: tenant?.emergencyContact.phone ?? "",
    emergencyRelationship: tenant?.emergencyContact.relationship ?? "",
  };
}

export function toCreateTenantRequest(values: TenantFormValues): CreateTenantRequest {
  return {
    fullName: values.fullName.trim(),
    idType: values.idType,
    idNumber: values.idNumber.replace(/\s/g, "").toUpperCase(),
    phone: values.phone.trim(),
    email: values.email.trim().toLowerCase(),
    whatsapp: values.whatsapp.trim() === "" ? null : values.whatsapp.trim(),
    address: values.address.trim() === "" ? null : values.address.trim(),
    emergencyContact: {
      name: values.emergencyName.trim(),
      phone: values.emergencyPhone.trim(),
      relationship: values.emergencyRelationship.trim(),
    },
  };
}
