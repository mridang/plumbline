import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { isoDate } from '@/lib/core';

const WHEN = '2026-12-11T09:30:00.000Z';

describe('isoDate', () => {
  it('decodes an ISO string in UTC to a Date', () => {
    expect(z.decode(isoDate, WHEN)).toEqual(new Date(WHEN));
  });

  it('decodes to a Date at the same instant', () => {
    expect(z.decode(isoDate, WHEN).getTime()).toBe(Date.parse(WHEN));
  });

  it('encodes a Date as an ISO string in UTC', () => {
    expect(z.encode(isoDate, new Date(WHEN))).toBe(WHEN);
  });

  it('round-trips a Date through the wire form', () => {
    const date = new Date('2026-06-01T00:00:00.123Z');
    expect(z.decode(isoDate, z.encode(isoDate, date))).toEqual(date);
  });

  it('rejects a date without a time', () => {
    expect(z.safeParse(isoDate, '2026-12-11').success).toBe(false);
  });

  it('rejects a time with an offset other than Z', () => {
    expect(z.safeParse(isoDate, '2026-12-11T10:30:00+01:00').success).toBe(
      false,
    );
  });

  it('rejects text that is not a date', () => {
    expect(z.safeParse(isoDate, 'yesterday').success).toBe(false);
  });

  it('rejects a value that is not a string', () => {
    expect(z.safeParse(isoDate, 1_786_000_000_000).success).toBe(false);
  });

  it('rejects a day that does not exist in the month', () => {
    expect(z.safeParse(isoDate, '2026-02-30T00:00:00.000Z').success).toBe(
      false,
    );
  });

  it('rejects a Date that is not a valid instant when encoding', () => {
    expect(() => z.encode(isoDate, new Date(Number.NaN))).toThrow(z.ZodError);
  });
});
