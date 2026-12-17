import { formatDocumentNumber } from './document-sequence.service';

describe('formatDocumentNumber', () => {
  it('pads per prefix', () => {
    expect(formatDocumentNumber('INV', 2026, 123)).toBe('INV-2026-000123');
    expect(formatDocumentNumber('RCT', 2026, 45)).toBe('RCT-2026-000045');
    expect(formatDocumentNumber('MJ', 2026, 42)).toBe('MJ-2026-0042');
  });
});
