import { describe, expect, it } from "vitest";
import { smsInfo } from "../sms";

describe("smsInfo", () => {
  it("counts an empty message as no segments", () => {
    expect(smsInfo("")).toMatchObject({ length: 0, segments: 0 });
  });

  it("fits 160 GSM characters in one segment and 161 in two", () => {
    expect(smsInfo("a".repeat(160))).toMatchObject({ length: 160, segments: 1, unicode: false });
    expect(smsInfo("a".repeat(161))).toMatchObject({ length: 161, segments: 2, perSegment: 153 });
    expect(smsInfo("a".repeat(306)).segments).toBe(2);
    expect(smsInfo("a".repeat(307)).segments).toBe(3);
  });

  it("counts extended GSM characters twice", () => {
    expect(smsInfo("{}").length).toBe(4);
    expect(smsInfo("€").length).toBe(2);
  });

  it("switches to the smaller unicode limits for other scripts", () => {
    expect(smsInfo("රු".repeat(35))).toMatchObject({ unicode: true, length: 70, segments: 1 });
    expect(smsInfo("රු".repeat(36))).toMatchObject({ unicode: true, segments: 2 });
  });
});
