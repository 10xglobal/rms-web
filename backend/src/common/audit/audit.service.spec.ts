import { sanitizeForAudit } from './audit.service';

describe('sanitizeForAudit', () => {
  it('drops secrets at any depth', () => {
    expect(
      sanitizeForAudit({ name: 'A', passwordHash: 'x', nested: { token: 'y', ok: 1 } }),
    ).toEqual({ name: 'A', nested: { ok: 1 } });
  });

  it('returns undefined for nothing', () => {
    expect(sanitizeForAudit(null)).toBeUndefined();
  });
});
