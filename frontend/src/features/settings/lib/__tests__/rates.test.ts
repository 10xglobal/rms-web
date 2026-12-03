import { describe, expect, it } from "vitest";
import { bpsToPercent, percentToBps } from "../rates";

describe("percent and basis points", () => {
  it("converts both ways without float maths", () => {
    expect(bpsToPercent(100)).toBe("1");
    expect(bpsToPercent(1000)).toBe("10");
    expect(bpsToPercent(250)).toBe("2.5");
    expect(bpsToPercent(5)).toBe("0.05");
    expect(percentToBps("2.5")).toBe(250);
    expect(percentToBps("10")).toBe(1000);
    expect(percentToBps("0.05")).toBe(5);
    expect(percentToBps("0.1")).toBe(10);
  });

  it("rejects anything that is not a plain percent", () => {
    expect(percentToBps("")).toBeNull();
    expect(percentToBps("-1")).toBeNull();
    expect(percentToBps("1.234")).toBeNull();
    expect(percentToBps("abc")).toBeNull();
  });
});
