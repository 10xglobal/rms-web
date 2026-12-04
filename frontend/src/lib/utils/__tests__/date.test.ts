import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, toIsoDate } from "../date";

describe("date helpers (Asia/Colombo)", () => {
  it("formats as 02 Dec 2026", () => {
    expect(formatDate("2026-12-02T05:00:00+05:30")).toBe("02 Dec 2026");
  });

  it("uses Colombo time, not the machine zone, around midnight", () => {
    // 19:00 UTC on 1 Dec is already 00:30 on 2 Dec in Colombo (UTC+5:30).
    const instant = new Date("2026-12-01T19:00:00Z");
    expect(formatDate(instant)).toBe("02 Dec 2026");
    expect(toIsoDate(instant)).toBe("2026-12-02");
    expect(formatDateTime(instant)).toBe("02 Dec 2026, 00:30");
  });
});
