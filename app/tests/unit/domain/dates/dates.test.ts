import { describe, expect, it } from 'vitest';
import { addCalendarMonths, compareIso, daysBetween, isIsoDate } from '@/domain/dates';

describe('isIsoDate', () => {
  it('accepts real calendar dates', () => {
    expect(isIsoDate('2026-07-01')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
  });
  it('rejects impossible or malformed dates', () => {
    expect(isIsoDate('2025-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('2026-7-1')).toBe(false);
    expect(isIsoDate('2026-07-01T00:00:00Z')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });
});

describe('daysBetween', () => {
  it('counts calendar days', () => {
    expect(daysBetween('2026-06-17', '2026-07-01')).toBe(14);
    expect(daysBetween('2026-07-01', '2026-07-01')).toBe(0);
    expect(daysBetween('2026-07-01', '2026-06-17')).toBe(-14);
  });
  it('ignores DST', () => {
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
  });
});

describe('addCalendarMonths', () => {
  it('clamps to month end', () => {
    expect(addCalendarMonths('2024-02-29', 24)).toBe('2026-02-28');
    expect(addCalendarMonths('2024-08-31', 24)).toBe('2026-08-31');
    expect(addCalendarMonths('2024-01-31', 1)).toBe('2024-02-29');
  });
  it('crosses years', () => {
    expect(addCalendarMonths('2024-11-15', 3)).toBe('2025-02-15');
  });
});

describe('compareIso', () => {
  it('orders dates', () => {
    expect(compareIso('2026-01-01', '2026-01-02')).toBe(-1);
    expect(compareIso('2026-01-02', '2026-01-01')).toBe(1);
    expect(compareIso('2026-01-01', '2026-01-01')).toBe(0);
  });
  it('supports the warranty boundary', () => {
    expect(compareIso('2026-07-01', addCalendarMonths('2024-07-01', 24)) <= 0).toBe(true);
    expect(compareIso('2026-07-01', addCalendarMonths('2024-06-30', 24)) > 0).toBe(true);
  });
});
