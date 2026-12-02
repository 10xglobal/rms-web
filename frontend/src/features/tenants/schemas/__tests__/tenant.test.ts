import { describe, expect, it } from "vitest";
import {
  isValidPhone,
  tenantFormDefaults,
  tenantFormSchema,
  toCreateTenantRequest,
  type TenantFormValues,
} from "../tenant";

const valid: TenantFormValues = {
  ...tenantFormDefaults(),
  fullName: "Nimali Perera",
  idType: "NIC",
  idNumber: "199012345678",
  phone: "+94 77 123 4567",
  email: "Nimali@Example.com",
  whatsapp: "",
  address: "",
  emergencyName: "Sunil Perera",
  emergencyPhone: "0712345678",
  emergencyRelationship: "Father",
};

function issues(values: TenantFormValues): string[] {
  const result = tenantFormSchema.safeParse(values);
  return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
}

describe("tenant form schema", () => {
  it("accepts a complete tenant", () => {
    expect(tenantFormSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts both NIC formats", () => {
    expect(issues({ ...valid, idNumber: "901234567V" })).toEqual([]);
    expect(issues({ ...valid, idNumber: "199012345678" })).toEqual([]);
  });

  it("rejects a malformed NIC", () => {
    expect(issues({ ...valid, idNumber: "12345" })).toEqual(["idNumber"]);
    expect(issues({ ...valid, idNumber: "9012345678Z" })).toEqual(["idNumber"]);
  });

  it("validates passports when the ID type is passport", () => {
    expect(issues({ ...valid, idType: "PASSPORT", idNumber: "N1234567" })).toEqual([]);
    expect(issues({ ...valid, idType: "PASSPORT", idNumber: "AB" })).toEqual(["idNumber"]);
  });

  it("checks phone numbers", () => {
    expect(isValidPhone("+94 77 312 4401")).toBe(true);
    expect(isValidPhone("077-312-4401")).toBe(true);
    expect(isValidPhone("12345")).toBe(false);
    expect(issues({ ...valid, phone: "abc" })).toEqual(["phone"]);
  });

  it("treats WhatsApp as optional but validates it when given", () => {
    expect(issues({ ...valid, whatsapp: "" })).toEqual([]);
    expect(issues({ ...valid, whatsapp: "nope" })).toEqual(["whatsapp"]);
  });

  it("requires a valid email and the emergency contact", () => {
    expect(issues({ ...valid, email: "not-an-email" })).toEqual(["email"]);
    expect(issues({ ...valid, emergencyName: "", emergencyRelationship: "" })).toEqual([
      "emergencyName",
      "emergencyRelationship",
    ]);
  });

  it("builds the API request with cleaned values", () => {
    const request = toCreateTenantRequest({ ...valid, idNumber: "901234567v", whatsapp: "" });
    expect(request.idNumber).toBe("901234567V");
    expect(request.email).toBe("nimali@example.com");
    expect(request.whatsapp).toBeNull();
    expect(request.address).toBeNull();
    expect(request.emergencyContact).toEqual({
      name: "Sunil Perera",
      phone: "0712345678",
      relationship: "Father",
    });
  });
});
