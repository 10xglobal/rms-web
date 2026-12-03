import { describe, expect, it } from "vitest";
import {
  MOVE_OUT_STEP_KEYS,
  breakdownRows,
  describeOutcome,
  moveOutStep,
  nextAction,
  refundCents,
  totalDeductionsCents,
} from "../settlement";

const rs = (n: number) => n * 100;

describe("settlement maths", () => {
  it("refunds the deposit less everything owed (contract example 1)", () => {
    const figures = {
      depositCents: rs(200_000),
      outstandingRentCents: rs(50_000),
      penaltiesCents: rs(10_000),
      maintenanceCents: rs(5_000),
      damagesCents: rs(12_000),
    };
    expect(totalDeductionsCents(figures)).toBe(rs(77_000));
    expect(refundCents(figures)).toBe(rs(123_000));
  });

  it("goes negative when the tenant owes more than the deposit (contract example 2)", () => {
    const figures = {
      depositCents: rs(100_000),
      outstandingRentCents: rs(120_000),
      penaltiesCents: rs(20_000),
      maintenanceCents: 0,
      damagesCents: 0,
    };
    expect(refundCents(figures)).toBe(rs(-40_000));
    expect(describeOutcome(refundCents(figures))).toEqual({
      outcome: "BALANCE_DUE",
      label: "Balance due from tenant",
      amountCents: rs(40_000),
    });
  });

  it("settles to nothing when the deductions equal the deposit", () => {
    const figures = {
      depositCents: rs(50_000),
      outstandingRentCents: rs(50_000),
      penaltiesCents: 0,
      maintenanceCents: 0,
      damagesCents: 0,
    };
    expect(refundCents(figures)).toBe(0);
    expect(describeOutcome(0).outcome).toBe("NIL");
  });

  it("keeps cents exact, with no float drift", () => {
    const figures = {
      depositCents: 1_000_001,
      outstandingRentCents: 333_333,
      penaltiesCents: 111_111,
      maintenanceCents: 10,
      damagesCents: 7,
    };
    expect(refundCents(figures)).toBe(1_000_001 - 333_333 - 111_111 - 10 - 7);
    expect(Number.isInteger(refundCents(figures))).toBe(true);
  });

  it("lists the formula rows in statement order, ending with the outcome", () => {
    const rows = breakdownRows({
      depositCents: rs(100),
      outstandingRentCents: rs(10),
      penaltiesCents: rs(5),
      maintenanceCents: 0,
      damagesCents: rs(20),
      refundCents: rs(65),
    });
    expect(rows.map((r) => r.key)).toEqual([
      "deposit",
      "rent",
      "penalties",
      "maintenance",
      "damages",
      "result",
    ]);
    expect(rows.map((r) => r.kind)).toEqual([
      "start",
      "minus",
      "minus",
      "minus",
      "minus",
      "result",
    ]);
    expect(rows[5]).toMatchObject({ label: "Refund to tenant", cents: rs(65) });
    const negative = breakdownRows({
      depositCents: 0,
      outstandingRentCents: rs(10),
      penaltiesCents: 0,
      maintenanceCents: 0,
      damagesCents: 0,
      refundCents: rs(-10),
    });
    expect(negative[5].label).toBe("Balance due from tenant");
  });
});

describe("move-out flow", () => {
  it("uses the five design brief steps", () => {
    expect([...MOVE_OUT_STEP_KEYS]).toEqual([
      "INSPECTION",
      "COMPARISON",
      "DEDUCTIONS",
      "SIGNATURES",
      "SETTLEMENT",
    ]);
  });

  it("derives the current step from the inspection and settlement", () => {
    const base = { leaseStatus: "MOVE_OUT" as const, settlement: null };
    expect(moveOutStep({ ...base, inspection: null })).toBe("INSPECTION");
    expect(moveOutStep({ ...base, inspection: { status: "IN_PROGRESS" } })).toBe("INSPECTION");
    expect(moveOutStep({ ...base, inspection: { status: "COMPLETED" } })).toBe("COMPARISON");
    expect(moveOutStep({ ...base, inspection: { status: "SIGNED" } })).toBe("DEDUCTIONS");
    const withSettlement = (
      status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "COMPLETED",
      signatureCount = 0,
    ) =>
      moveOutStep({
        leaseStatus: "MOVE_OUT",
        inspection: { status: "SIGNED" },
        settlement: { status, signatureCount },
      });
    expect(withSettlement("DRAFT", 0)).toBe("DEDUCTIONS");
    expect(withSettlement("DRAFT", 1)).toBe("SIGNATURES");
    expect(withSettlement("PENDING_APPROVAL", 2)).toBe("SETTLEMENT");
    expect(withSettlement("APPROVED", 2)).toBe("SETTLEMENT");
    expect(withSettlement("COMPLETED", 2)).toBe("SETTLEMENT");
  });

  it("points each role at its own next action", () => {
    type Input = Parameters<typeof nextAction>[0];
    const none = { tenantSigned: false, managerSigned: false };
    const both = { tenantSigned: true, managerSigned: true };
    const step = (
      role: Input["role"],
      inspection: Input["inspection"],
      settlement: Input["settlement"] = null,
      leaseStatus: Input["leaseStatus"] = "MOVE_OUT",
    ) => nextAction({ role, leaseStatus, inspection, settlement });

    expect(step("MANAGER", null)).toBe("START_INSPECTION");
    expect(step("TENANT", null)).toBeNull();
    expect(step("MANAGER", null, null, "ACTIVE")).toBeNull();
    expect(step("MAINTENANCE", { status: "IN_PROGRESS", ...none })).toBe("CONTINUE_INSPECTION");
    expect(step("MANAGER", { status: "COMPLETED", ...none })).toBe("SIGN_INSPECTION");
    expect(
      step("MANAGER", { status: "COMPLETED", tenantSigned: false, managerSigned: true }),
    ).toBeNull();
    expect(step("TENANT", { status: "COMPLETED", tenantSigned: false, managerSigned: true })).toBe(
      "SIGN_INSPECTION",
    );
    expect(step("SUPER_ADMIN", { status: "SIGNED", ...both })).toBe("CALCULATE");

    const signed = { status: "SIGNED" as const, ...both };
    expect(step("MANAGER", signed, { status: "DRAFT", ...none })).toBe("SIGN_SETTLEMENT");
    expect(step("TENANT", signed, { status: "PENDING_APPROVAL", ...both })).toBeNull();
    expect(step("MANAGER", signed, { status: "PENDING_APPROVAL", ...both })).toBe("APPROVE");
    expect(step("ACCOUNTANT", signed, { status: "APPROVED", ...both })).toBe("COMPLETE");
    expect(step("MANAGER", signed, { status: "COMPLETED", ...both })).toBe("PRINT");
  });
});
