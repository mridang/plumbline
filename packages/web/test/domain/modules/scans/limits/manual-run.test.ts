import { describe, expect, it } from '@jest/globals';

import {
  MANUAL_RUN_INTERVAL_SECONDS,
  ManualRunLimit,
} from '@/domain/modules/scans/limits/manual-run';

const manualRunLimit = new ManualRunLimit();

const last = '2026-01-01T10:00:00.000Z';
const at = (seconds: number): number => Date.parse(last) + seconds * 1000;

describe('secondsUntilNextRun', () => {
  it('is the whole interval just after a run, and counts down to zero at five minutes', () => {
    expect(MANUAL_RUN_INTERVAL_SECONDS).toBe(300);
    expect(manualRunLimit.secondsUntilNextRun(last, at(0))).toBe(300);
    expect(manualRunLimit.secondsUntilNextRun(last, at(1))).toBe(299);
    expect(manualRunLimit.secondsUntilNextRun(last, at(299))).toBe(1);
    expect(manualRunLimit.secondsUntilNextRun(last, at(300))).toBe(0);
    expect(manualRunLimit.secondsUntilNextRun(last, at(86_400))).toBe(0);
  });

  it('counts a part-second as a whole one, so the wait is never cut short', () => {
    expect(manualRunLimit.secondsUntilNextRun(last, at(0) + 900)).toBe(300);
    expect(manualRunLimit.secondsUntilNextRun(last, at(299) + 999)).toBe(1);
    expect(manualRunLimit.secondsUntilNextRun(last, at(300) - 1)).toBe(1);
  });

  it('is zero when the site was never run, or the time is unreadable', () => {
    expect(manualRunLimit.secondsUntilNextRun(undefined, at(0))).toBe(0);
    expect(manualRunLimit.secondsUntilNextRun('not a time', at(0))).toBe(0);
  });

  it('never asks for more than the interval, even if the clock reads before the run', () => {
    expect(manualRunLimit.secondsUntilNextRun(last, at(-3600))).toBe(300);
  });
});

describe('waitMessage', () => {
  it('says how long to wait in minutes and seconds', () => {
    expect(manualRunLimit.waitMessage(299)).toContain(
      'try again in 4 min 59 s',
    );
    expect(manualRunLimit.waitMessage(120)).toContain('try again in 2 min.');
    expect(manualRunLimit.waitMessage(45)).toContain('try again in 45 s.');
  });
});

describe('nextRunAt and secondsLeft', () => {
  it('is five minutes after the last run, or nothing', () => {
    expect(manualRunLimit.nextRunAt(last)).toBe(at(300));
    expect(manualRunLimit.nextRunAt()).toBe(0);
    expect(manualRunLimit.nextRunAt('not a time')).toBe(0);
  });

  it('counts the seconds left to a moment, from the interval down to zero', () => {
    expect(manualRunLimit.secondsLeft(at(300), at(0))).toBe(300);
    expect(manualRunLimit.secondsLeft(at(300), at(240))).toBe(60);
    expect(manualRunLimit.secondsLeft(at(300), at(300))).toBe(0);
    expect(manualRunLimit.secondsLeft(at(300), at(400))).toBe(0);
    expect(manualRunLimit.secondsLeft(0, at(0))).toBe(0);
  });
});

describe('formatCountdown', () => {
  it('reads like a clock', () => {
    expect(manualRunLimit.formatCountdown(300)).toBe('5:00');
    expect(manualRunLimit.formatCountdown(299)).toBe('4:59');
    expect(manualRunLimit.formatCountdown(61)).toBe('1:01');
    expect(manualRunLimit.formatCountdown(9)).toBe('0:09');
    expect(manualRunLimit.formatCountdown(0)).toBe('0:00');
  });
});
