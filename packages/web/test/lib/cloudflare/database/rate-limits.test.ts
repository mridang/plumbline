import { describe, expect, it } from '@jest/globals';

import { D1RateLimitStore } from '@/lib/cloudflare/database/rate-limits';
import { RATE_LIMITS_TABLE } from '../../../helpers/db/counters-table';
import { d1Engine } from '../../../helpers/db/d1-engine';

/** A store over the real SQL on an in-memory SQLite, as D1 would run it. */
const store = () => new D1RateLimitStore(d1Engine(RATE_LIMITS_TABLE).d1);

describe('D1RateLimitStore.hit', () => {
  it('starts a counter at one and counts each hit after it', async () => {
    const counters = store();
    expect(await counters.hit('k', 1000, 60)).toEqual({
      count: 1,
      windowStart: 1000,
    });
    expect(await counters.hit('k', 1010, 60)).toEqual({
      count: 2,
      windowStart: 1000,
    });
  });

  it('starts again at one once the window has run out', async () => {
    const counters = store();
    await counters.hit('k', 1000, 60);
    expect(await counters.hit('k', 1060, 60)).toEqual({
      count: 1,
      windowStart: 1060,
    });
  });

  it('keeps each key on its own', async () => {
    const counters = store();
    await counters.hit('a', 1000, 60);
    const { count } = await counters.hit('b', 1000, 60);
    expect(count).toBe(1);
  });

  it('fails when there is no counter table to answer', async () => {
    await expect(
      new D1RateLimitStore(d1Engine().d1).hit('k', 1, 60),
    ).rejects.toThrow();
  });
});

describe('D1RateLimitStore.purge', () => {
  it('forgets counters whose window opened before the cut-off, and keeps the rest', async () => {
    const counters = store();
    await counters.hit('old', 1000, 60);
    await counters.hit('recent', 5000, 60);
    await counters.purge(3000);
    const old = await counters.hit('old', 5001, 60);
    const recent = await counters.hit('recent', 5001, 60);
    expect(old.count).toBe(1);
    expect(recent.count).toBe(2);
  });
});
