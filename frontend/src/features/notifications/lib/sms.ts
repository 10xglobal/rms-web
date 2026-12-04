const GSM_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const GSM_EXTENDED = new Set("^{}\\[~]|€\f");

export interface SmsInfo {
  /** Characters counted the way the carrier does (extended GSM characters count twice). */
  length: number;
  segments: number;
  /** True when a character outside the GSM alphabet forces UCS-2, which fits far less per message. */
  unicode: boolean;
  /** Characters that fit in each segment of this message. */
  perSegment: number;
}

function segmentsFor(length: number, single: number, joined: number): number {
  if (length === 0) return 0;
  return length <= single ? 1 : Math.ceil(length / joined);
}

/** Length and segment count of an SMS. GSM-7 holds 160 (153 when joined), UCS-2 holds 70 (67). */
export function smsInfo(text: string): SmsInfo {
  const chars = [...text];
  const unicode = chars.some((c) => !GSM_BASIC.has(c) && !GSM_EXTENDED.has(c));
  if (unicode) {
    const length = chars.reduce((n, c) => n + (c.length > 1 ? 2 : 1), 0);
    return {
      length,
      unicode,
      segments: segmentsFor(length, 70, 67),
      perSegment: length > 70 ? 67 : 70,
    };
  }
  const length = chars.reduce((n, c) => n + (GSM_EXTENDED.has(c) ? 2 : 1), 0);
  return {
    length,
    unicode,
    segments: segmentsFor(length, 160, 153),
    perSegment: length > 160 ? 153 : 160,
  };
}
