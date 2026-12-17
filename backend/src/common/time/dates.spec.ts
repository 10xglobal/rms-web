import {
  addMonths,
  colomboDateOf,
  dbDate,
  diffDays,
  formatDisplayDate,
  isIsoDate,
  isoDate,
  isoDateTime,
  isMonth,
  lastOfMonth,
  parseIsoDateTime,
  startOfColomboDay,
} from './dates';

describe('calendar helpers', () => {
  it('validates dates and months', () => {
    expect(isIsoDate('2026-12-02')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-2-3')).toBe(false);
    expect(isMonth('2026-12')).toBe(true);
    expect(isMonth('2026-13')).toBe(false);
  });

  it('adds months with day clamping, across years and leap days', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('counts whole days and month ends', () => {
    expect(diffDays('2026-12-11', '2026-12-05')).toBe(6);
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(1);
    expect(lastOfMonth('2028-02')).toBe('2028-02-29');
  });

  it('round trips @db.Date values without shifting', () => {
    expect(isoDate(dbDate('2026-12-02'))).toBe('2026-12-02');
  });
});

describe('Colombo time', () => {
  it('serialises moments with the +05:30 offset', () => {
    const value = isoDateTime(new Date('2026-12-02T03:35:00Z'));
    expect(value).toBe('2026-12-02T09:05:00+05:30');
    expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$/);
  });

  it('takes the Colombo calendar date, not the UTC one', () => {
    // 20:00 UTC on 1 Dec is 01:30 on 2 Dec in Colombo.
    expect(colomboDateOf(new Date('2026-12-01T20:00:00Z'))).toBe('2026-12-02');
    expect(startOfColomboDay('2026-12-02').toISOString()).toBe('2026-12-01T18:30:00.000Z');
  });

  it('parses timestamps only when they carry an offset', () => {
    expect(parseIsoDateTime('2026-12-02T09:05:00+05:30')?.toISOString()).toBe(
      '2026-12-02T03:35:00.000Z',
    );
    expect(parseIsoDateTime('2026-12-02T09:05:00')).toBeNull();
    expect(parseIsoDateTime('nonsense')).toBeNull();
  });

  it('formats display dates', () => {
    expect(formatDisplayDate('2026-12-02')).toBe('02 Dec 2026');
  });
});
