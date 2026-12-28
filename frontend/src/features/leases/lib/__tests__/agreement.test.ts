import { describe, expect, it } from "vitest";
import { canUploadAgreement, isMissingAgreement } from "../agreement";

describe("agreement flag", () => {
  it("flags only a lease whose hasAgreement is false", () => {
    expect(isMissingAgreement({ hasAgreement: false })).toBe(true);
    expect(isMissingAgreement({ hasAgreement: true })).toBe(false);
  });

  it("lets only super admins and managers upload", () => {
    expect(canUploadAgreement("SUPER_ADMIN")).toBe(true);
    expect(canUploadAgreement("MANAGER")).toBe(true);
    for (const role of ["ACCOUNTANT", "MAINTENANCE", "TENANT"] as const) {
      expect(canUploadAgreement(role)).toBe(false);
    }
    expect(canUploadAgreement(undefined)).toBe(false);
  });
});
