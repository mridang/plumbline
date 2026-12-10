/**
 * @packageDocumentation
 *
 * Rate limit counters in D1, so every Worker instance sees the same counts.
 * The counting is one atomic SQL statement, so two requests arriving together
 * cannot both read the same count.
 */

import type { RateLimitStore } from '@/utils/limit';

/** The statement that counts a hit; one round trip, atomic. */
const HIT_SQL = `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
ON CONFLICT(key) DO UPDATE SET
  count = CASE WHEN rate_limits.window_start <= ?3 THEN 1 ELSE rate_limits.count + 1 END,
  window_start = CASE WHEN rate_limits.window_start <= ?3 THEN ?2 ELSE rate_limits.window_start END
RETURNING count, window_start`;

/**
 * The {@link RateLimitStore} backed by a D1 binding's `rate_limits` table.
 *
 * @public
 */
export class D1RateLimitStore implements RateLimitStore {
  /**
   * Make a store over a D1 database.
   *
   * @param d1 - the database that holds the `rate_limits` table
   */
  public constructor(private readonly d1: D1Database) {}

  /**
   * Record a hit on `key` at `now` (seconds).
   *
   * @param key - the counter to hit
   * @param now - the current time in Unix seconds
   * @param windowSeconds - how long a window lasts
   * @returns the count and when its window opened
   */
  public async hit(
    key: string,
    now: number,
    windowSeconds: number,
  ): Promise<{
    /** How many hits the window has had, this one included. */
    readonly count: number;
    /** When the window opened, in Unix seconds. */
    readonly windowStart: number;
  }> {
    const row = await this.d1
      .prepare(HIT_SQL)
      .bind(key, now, now - windowSeconds)
      .first();
    if (!D1RateLimitStore.isHitRow(row)) {
      throw new Error('rate limit counter did not answer');
    }
    return { count: row.count, windowStart: row.window_start };
  }

  /**
   * Forget counters whose window opened before `before` (seconds).
   *
   * @param before - the cut-off, in Unix seconds
   */
  public async purge(before: number): Promise<void> {
    await this.d1
      .prepare('DELETE FROM rate_limits WHERE window_start < ?1')
      .bind(before)
      .run();
  }

  /**
   * Whether a value is a row shaped like `{ count, window_start }`.
   *
   * @param value - what the database returned
   * @returns `true` when the value is a counter row
   */
  private static isHitRow(value: unknown): value is Readonly<{
    /** How many hits the window has had. */
    count: number;
    /** When the window opened, in Unix seconds. */
    window_start: number;
  }> {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    return (
      'count' in value &&
      typeof value.count === 'number' &&
      'window_start' in value &&
      typeof value.window_start === 'number'
    );
  }
}
