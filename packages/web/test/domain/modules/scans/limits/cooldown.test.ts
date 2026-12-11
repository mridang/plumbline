import { describe, expect, it } from '@jest/globals';

import {
  PURGE_IDLE_SECONDS,
  SCAN_COOLDOWN,
  SCAN_RUN,
  ScanCooldownService,
} from '@/domain/modules/scans/limits/cooldown';
import { FixedClock } from '@/utils/clock';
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
  new ScanCooldownService(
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
