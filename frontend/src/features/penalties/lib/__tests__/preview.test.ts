import { describe, expect, it } from "vitest";
import { percentOfCents, previewPenalty } from "../preview";

const simple = {
  penaltyRateBps: 100,
  penaltyGraceDays: 0,
  penaltyCapPct: null,
  penaltyCompounding: false,
};

describe("previewPenalty", () => {
  it("charges one percent a day on the unpaid balance", () => {
    const p = previewPenalty(12_500_000, 10, simple);
    expect(p.firstDayCents).toBe(125_000);
    expect(p.totalCents).toBe(1_250_000);
    expect(p.chargedDays).toBe(10);
  });

  it("starts after the grace days", () => {
    const p = previewPenalty(12_500_000, 10, { ...simple, penaltyGraceDays: 4 });
    expect(p.chargedDays).toBe(6);
    expect(p.totalCents).toBe(750_000);
    expect(previewPenalty(12_500_000, 3, { ...simple, penaltyGraceDays: 4 }).totalCents).toBe(0);
  });

  it("follows the rate", () => {
    expect(previewPenalty(10_000_000, 1, { ...simple, penaltyRateBps: 250 }).totalCents).toBe(
      250_000,
    );
  });

  it("stops at the cap", () => {
    const p = previewPenalty(10_000_000, 30, { ...simple, penaltyCapPct: 10 });
    expect(p.capCents).toBe(1_000_000);
    expect(p.totalCents).toBe(1_000_000);
    expect(p.capped).toBe(true);
  });

  it("compounds on unpaid penalties when asked", () => {
    const p = previewPenalty(10_000_000, 2, { ...simple, penaltyCompounding: true });
    expect(p.totalCents).toBe(100_000 + 101_000);
  });
});

describe("percentOfCents", () => {
  it("rounds half up to whole cents", () => {
    expect(percentOfCents(1_000_00, 50)).toBe(500);
    expect(percentOfCents(1, 5_000)).toBe(1);
    expect(percentOfCents(3, 5_000)).toBe(2);
    expect(percentOfCents(0, 250)).toBe(0);
  });
});
