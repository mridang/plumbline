import { describe, expect, it } from '@jest/globals';
import {
  MANUAL_RUN_INTERVAL_SECONDS,
  PURGE_IDLE_SECONDS,
  SCAN_COOLDOWN,
  SCAN_RUN,
} from '@/domain/modules/cooldown/model';
import {
  CooldownService,
  ManualRunLimit,
} from '@/domain/modules/cooldown/service';
import { FixedClock } from '@/utils/clock';
import { testServices } from '../../../helpers/graph';
import type { RateLimitStore } from '@/utils/limit';

/** A fake set of counters: fixed windows held in a map. */
function memoryStore() {
  const counters = new Map<string, { count: number; windowStart: number }>();
  const purged: number[] = [];
  const store: RateLimitStore = {
    async hit(key, now, windowSeconds) {
      const found = counters.get(key);
      const next =
        found && found.windowStart > now - windowSeconds
          ? { ...found, count: found.count + 1 }
          : { count: 1, windowStart: now };
      counters.set(key, next);
      return next;
    },
    async purge(before) {
      purged.push(before);
    },
  };
  return { store, counters, purged };
}

/** Work started in the background, held so a test can wait for it. */
const background: Promise<unknown>[] = [];

/** The cooldown over `store`, with the clock and dice a test chooses. */
const cooldown = (
  store: RateLimitStore,
  over: { clock?: FixedClock; random?: () => number } = {},
) =>
  new CooldownService(
    store,
    over.clock ?? new FixedClock(1000 * 1000),
    over.random ?? (() => 0.5),
    (work) => {
      background.push(work);
    },
  );

const PAGE = 'https://example.com/';

describe('SCAN_COOLDOWN', () => {
  it('allows one scan of a page every five minutes', () => {
    expect(SCAN_COOLDOWN).toMatchObject({ limit: 1, windowSeconds: 300 });
  });
});

describe('claimScan', () => {
  it('lets the first scan of a page go ahead', async () => {
    const { store } = memoryStore();
    expect(await cooldown(store).claimScan(PAGE)).toMatchObject({
      allowed: true,
    });
  });

  it('refuses a second scan of the page within five minutes, saying how long to wait', async () => {
    const { store } = memoryStore();
    await cooldown(store).claimScan(PAGE);
    expect(
      await cooldown(store, {
        clock: new FixedClock((1000 + 120) * 1000),
      }).claimScan(PAGE),
    ).toEqual({ allowed: false, retryAfterSeconds: 180 });
  });

  it('lets the page be scanned again once five minutes have passed', async () => {
    const { store } = memoryStore();
    await cooldown(store).claimScan(PAGE);
    expect(
      await cooldown(store, {
        clock: new FixedClock((1000 + 300) * 1000),
      }).claimScan(PAGE),
    ).toMatchObject({ allowed: true });
  });

  it('counts each page on its own', async () => {
    const { store } = memoryStore();
    await cooldown(store).claimScan(PAGE);
    expect(
      await cooldown(store).claimScan('https://example.com/other'),
    ).toMatchObject({ allowed: true });
  });

  it('keys the counter by the page', async () => {
    const { store, counters } = memoryStore();
    await cooldown(store).claimScan(PAGE);
    expect([...counters.keys()]).toEqual([`scan-page:${PAGE}`]);
  });

  it('now and then sweeps away counters idle for an hour', async () => {
    const { store, purged } = memoryStore();
    await cooldown(store, { random: () => 0 }).claimScan(PAGE);
    await Promise.all(background.splice(0));
    expect(purged).toEqual([1000 - PURGE_IDLE_SECONDS]);
  });

  it('does not sweep on most scans', async () => {
    const { store, purged } = memoryStore();
    await cooldown(store).claimScan(PAGE);
    expect(purged).toEqual([]);
  });

  it('lets the scan go ahead when the counters cannot be reached', async () => {
    const broken: RateLimitStore = {
      hit: async () => {
        throw new Error('down');
      },
      purge: async () => {},
    };
    expect(await cooldown(broken).claimScan(PAGE)).toMatchObject({
      allowed: true,
    });
  });
});

describe('cooldownMessage', () => {
  it.each([
    [180, 'try again in 3 min.'],
    [185, 'try again in 3 min 5 s.'],
    [42, 'try again in 42 s.'],
  ])('words a wait of %i seconds', (seconds, ending) => {
    const message = cooldown(memoryStore().store).cooldownMessage(
      PAGE,
      seconds,
    );
    expect(message).toContain(`${PAGE} was checked less than 5 minutes ago.`);
    expect(message.endsWith(ending)).toBe(true);
  });
});

describe('claimRun', () => {
  it('runs the checks of a scan once, and refuses another run of the same scan', async () => {
    const { store } = memoryStore();
    expect(SCAN_RUN).toMatchObject({ limit: 1, windowSeconds: 600 });
    const runs = [
      await cooldown(store).claimRun('abc.def'),
      await cooldown(store).claimRun('abc.def'),
      await cooldown(store).claimRun('other.id'),
    ];
    expect(runs).toMatchObject([
      { allowed: true },
      { allowed: false },
      { allowed: true },
    ]);
  });

  it('lets the run through when the counters cannot be reached', async () => {
    const broken: RateLimitStore = {
      hit: async () => {
        throw new Error('down');
      },
      purge: async () => {},
    };
    expect(await cooldown(broken).claimRun('abc.def')).toEqual({
      allowed: true,
      remaining: 0,
    });
  });
});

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

describe('CooldownService', () => {
  it('counts a scan of a page and tells the second one to wait', async () => {
    const { cooldown: limits } = testServices();
    const first = await limits.claimScan('https://example.com/');
    expect(first.allowed).toBe(true);
    const second = await limits.claimScan('https://example.com/');
    expect(second.allowed).toBe(false);
    expect(limits.cooldownMessage('https://example.com/', 60)).toContain(
      'example.com',
    );
  });
});
