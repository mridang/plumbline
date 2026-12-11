import { beforeEach, describe, expect, it } from '@jest/globals';

import { D1RateLimitStore } from '@/lib/cloudflare';
import { RateLimiter, MemoryRateLimitStore } from '@/utils/limit';
import { FixedClock } from '@/utils/clock';
import { RATE_LIMITS_TABLE } from '../../helpers/db/counters-table';
import { d1Engine } from '../../helpers/db/d1-engine';
import type { RateLimit } from '@/utils/limit';

const TOOLS: RateLimit = { name: 'tool', limit: 3, windowSeconds: 60 };

/** A limiter and the clock that stands still under it. */
interface Limited {
  /** The limiter. */
  readonly limiter: RateLimiter;
  /** The clock it reads. */
  readonly clock: FixedClock;
}

/** A limiter over the real SQL on an in-memory SQLite, as D1 would run it, and a clock that stands still. */
function limiter(): Limited {
  const clock = new FixedClock(1_000_000);
  return {
    limiter: new RateLimiter(
      new D1RateLimitStore(d1Engine(RATE_LIMITS_TABLE).d1),
      clock,
    ),
    clock,
  };
}

/** Move the clock to `second` (Unix seconds). */
function at(clock: FixedClock, second: number): void {
  clock.advance(second * 1000 - clock.nowMs());
}

describe('RateLimiter.check', () => {
  let subject: ReturnType<typeof limiter>;
  beforeEach(() => {
    subject = limiter();
  });

  it('lets a subject through until it has used up the window', async () => {
    const { limiter: rate, clock } = subject;
    at(clock, 1000);
    const answers = [
      await rate.check(TOOLS, 'ann'),
      await rate.check(TOOLS, 'ann'),
      await rate.check(TOOLS, 'ann'),
    ];
    expect(answers).toEqual([
      { allowed: true, remaining: 2 },
      { allowed: true, remaining: 1 },
      { allowed: true, remaining: 0 },
    ]);
  });

  it('refuses the next hit and says how long until the window ends', async () => {
    const { limiter: rate, clock } = subject;
    at(clock, 1001);
    await rate.check(TOOLS, 'ann');
    await rate.check(TOOLS, 'ann');
    await rate.check(TOOLS, 'ann');
    at(clock, 1030);
    expect(await rate.check(TOOLS, 'ann')).toEqual({
      allowed: false,
      retryAfterSeconds: 31,
    });
  });

  it('starts a fresh window once the old one has run out', async () => {
    const { limiter: rate, clock } = subject;
    at(clock, 1001);
    for (let hit = 0; hit < 4; hit += 1) {
      await rate.check(TOOLS, 'ann');
    }
    at(clock, 1061);
    expect(await rate.check(TOOLS, 'ann')).toEqual({
      allowed: true,
      remaining: 2,
    });
  });

  it('counts each subject, and each named limit, on its own', async () => {
    const { limiter: rate, clock } = subject;
    at(clock, 1001);
    for (let hit = 0; hit < 4; hit += 1) {
      await rate.check(TOOLS, 'ann');
    }
    const other = await rate.check(TOOLS, 'bob');
    const another = await rate.check({ ...TOOLS, name: 'register' }, 'ann');
    expect(other.allowed).toBe(true);
    expect(another.allowed).toBe(true);
  });

  it('never tells a client to retry in less than a second', async () => {
    const { limiter: rate, clock } = subject;
    at(clock, 1001);
    for (let hit = 0; hit < 3; hit += 1) {
      await rate.check(TOOLS, 'ann');
    }
    at(clock, 1060);
    const answer = await rate.check(TOOLS, 'ann');
    expect(!answer.allowed && answer.retryAfterSeconds).toBeGreaterThanOrEqual(
      1,
    );
  });
});

describe('RateLimiter.purge', () => {
  it('forgets counters idle for longer than asked, and keeps the recent ones', async () => {
    const { limiter: rate, clock } = limiter();
    at(clock, 1000);
    await rate.check(TOOLS, 'old');
    at(clock, 5480);
    await rate.check(TOOLS, 'recent');
    at(clock, 5500);
    await rate.purge(1000);
    // `old` starts again at one (its row is gone), `recent` is still counted.
    at(clock, 5501);
    expect(await rate.check(TOOLS, 'old')).toEqual({
      allowed: true,
      remaining: 2,
    });
    at(clock, 5502);
    expect(await rate.check(TOOLS, 'recent')).toEqual({
      allowed: true,
      remaining: 1,
    });
  });
});

describe('MemoryRateLimitStore', () => {
  it('counts hits in a window and starts again when the window has run out', async () => {
    const store = new MemoryRateLimitStore();
    expect(await store.hit('k', 100, 60)).toEqual({
      count: 1,
      windowStart: 100,
    });
    expect(await store.hit('k', 130, 60)).toEqual({
      count: 2,
      windowStart: 100,
    });
    expect(await store.hit('k', 161, 60)).toEqual({
      count: 1,
      windowStart: 161,
    });
  });

  it('keeps one counter for each key', async () => {
    const store = new MemoryRateLimitStore();
    await store.hit('a', 100, 60);
    const b = await store.hit('b', 100, 60);
    expect(b.count).toBe(1);
  });

  it('forgets counters whose window opened before the cut-off', async () => {
    const store = new MemoryRateLimitStore();
    await store.hit('old', 100, 60);
    await store.hit('new', 500, 60);
    await store.purge(300);
    const old = await store.hit('old', 510, 60);
    const recent = await store.hit('new', 510, 60);
    expect(old.count).toBe(1);
    expect(recent.count).toBe(2);
  });

  it('works under the limiter like any other store', async () => {
    const counter = new RateLimiter(new MemoryRateLimitStore(), {
      nowSeconds: () => 1000,
    });
    const rule = { name: 'x', limit: 2, windowSeconds: 60 };
    const first = await counter.check(rule, 'me');
    const second = await counter.check(rule, 'me');
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(await counter.check(rule, 'me')).toEqual({
      allowed: false,
      retryAfterSeconds: 60,
    });
  });
});
