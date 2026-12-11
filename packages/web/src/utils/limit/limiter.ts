import type {
  RateClock,
  RateCounter,
  RateDecision,
  RateLimit,
  RateLimitStore,
} from './types';

/**
 * Counts hits against limits and says whether each may go ahead.
 *
 * @public
 */
export class RateLimiter implements RateCounter {
  /**
   * Make a limiter.
   *
   * @param store - where the counters live
   * @param clock - where the time comes from
   */
  public constructor(
    private readonly store: RateLimitStore,
    private readonly clock: RateClock,
  ) {}

  /**
   * Record one hit by `subject` against `limit` and say whether it may go ahead.
   *
   * @param limit - the limit to count against
   * @param subject - who is making the request
   * @returns whether it may go ahead, and how long to wait if not
   */
  public async check(limit: RateLimit, subject: string): Promise<RateDecision> {
    const now = this.clock.nowSeconds();
    const { count, windowStart } = await this.store.hit(
      `${limit.name}:${subject}`,
      now,
      limit.windowSeconds,
    );
    return count <= limit.limit
      ? { allowed: true, remaining: limit.limit - count }
      : {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            windowStart + limit.windowSeconds - now,
          ),
        };
  }

  /**
   * Sweep away counters that have been idle for at least `idleSeconds`. Cheap,
   * so callers run it now and then (a small fraction of requests) rather than
   * on a schedule.
   *
   * @param idleSeconds - how long a counter must have been idle, in seconds
   */
  public async purge(idleSeconds: number): Promise<void> {
    await this.store.purge(this.clock.nowSeconds() - idleSeconds);
  }
}
