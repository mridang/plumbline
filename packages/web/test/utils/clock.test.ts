import { describe, expect, it } from '@jest/globals';

import { FixedClock, SystemClock } from '@/utils/clock';

describe('SystemClock', () => {
  it('says a time between the two moments it was asked in', () => {
    const before = Date.now();
    const ms = new SystemClock().nowMs();
    expect(ms).toBeGreaterThanOrEqual(before);
    expect(ms).toBeLessThanOrEqual(Date.now());
  });

  it('says the same moment in seconds and as a timestamp', () => {
    const clock = new SystemClock();
    expect(Math.abs(clock.nowSeconds() - Date.now() / 1000)).toBeLessThan(2);
    expect(Math.abs(Date.parse(clock.nowIso()) - Date.now())).toBeLessThan(
      2000,
    );
  });
});

describe('FixedClock', () => {
  const at = Date.parse('2026-11-05T12:00:00.000Z');

  it('says one moment in every unit', () => {
    const clock = new FixedClock(at);
    expect(clock.nowMs()).toBe(at);
    expect(clock.nowSeconds()).toBe(at / 1000);
    expect(clock.nowIso()).toBe('2026-11-05T12:00:00.000Z');
  });

  it('stands still until it is moved on', () => {
    const clock = new FixedClock(at);
    expect(clock.nowMs()).toBe(clock.nowMs());
    clock.advance(90_000);
    expect(clock.nowIso()).toBe('2026-11-05T12:01:30.000Z');
  });
});
