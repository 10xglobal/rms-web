import { describe, expect, it } from "vitest";
import { formatCentsPlain, formatMoney, parseMoneyToCents, sumCents } from "../money";

describe("formatMoney", () => {
  it("formats integer cents as LKR with grouping", () => {
    expect(formatMoney(12_500_000)).toBe("Rs. 125,000.00");
    expect(formatMoney(5)).toBe("Rs. 0.05");
    expect(formatMoney(0)).toBe("Rs. 0.00");
    expect(formatMoney(100_000_000_00)).toBe("Rs. 100,000,000.00");
  });

  it("keeps the sign in front of the currency", () => {
    expect(formatMoney(-12_550)).toBe("-Rs. 125.50");
  });

  it("rejects fractional cents instead of rounding silently", () => {
    expect(() => formatMoney(10.5)).toThrow();
  });
});

describe("parseMoneyToCents", () => {
  it("parses decimals without float error", () => {
    expect(parseMoneyToCents("125,000.50")).toBe(12_500_050);
    expect(parseMoneyToCents("0.1")).toBe(10);
    expect(parseMoneyToCents("19.99")).toBe(1_999);
    expect(parseMoneyToCents("1.15")).toBe(115);
  });

  it("accepts the currency prefix, spaces and negatives", () => {
    expect(parseMoneyToCents("Rs. 1,250")).toBe(125_000);
    expect(parseMoneyToCents("-3.5")).toBe(-350);
  });

  it("returns null for invalid input", () => {
    expect(parseMoneyToCents("")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
    expect(parseMoneyToCents("1.234")).toBeNull();
    expect(parseMoneyToCents("1.2.3")).toBeNull();
  });
});

describe("sumCents and formatCentsPlain", () => {
  it("adds in integer space", () => {
    expect(sumCents([10, 20, 30])).toBe(60);
    expect(sumCents([])).toBe(0);
    expect(() => sumCents([1, 0.5])).toThrow();
  });

  it("round trips through the input format", () => {
    expect(formatCentsPlain(12_500_050)).toBe("125000.50");
    expect(formatCentsPlain(-5)).toBe("-0.05");
    expect(parseMoneyToCents(formatCentsPlain(987_654_321))).toBe(987_654_321);
  });
});
