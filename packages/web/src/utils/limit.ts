/**
 * @packageDocumentation
 *
 * Rate limiting with fixed windows, and the one port every limit in the app
 * counts through. A {@link RateLimit} says how many hits a window allows;
 * {@link RateLimiter.check} records one hit for a subject (a user, a client, an
 * address) and answers whether it may go ahead. Where the counters live is a
 * {@link RateLimitStore}: plain Node objects in {@link MemoryRateLimitStore},
 * a shared database in production. Which one the app uses is chosen in one
 * place (the app's own limits module), so nothing that limits a request knows.
 *
 * Fixed windows are coarse (a burst can straddle two windows and briefly see
 * twice the limit) but they are cheap and predictable, which is what protects a
 * small app from a runaway client.
 */

/**
 * How many hits a named thing may take in a window of a given length.
 *
 * @public
 */
export interface RateLimit {
  /** What is limited, e.g. `mcp-tool-call`; part of the counter's key. */
  readonly name: string;
  /** The most hits one subject may make in a window. */
  readonly limit: number;
  /** How long a window lasts, in seconds. */
  readonly windowSeconds: number;
}

/**
 * The answer to "may this go ahead?".
 *
 * @public
 */
export type RateDecision =
  | Readonly<{
      /** Whether the hit may go ahead. */
      allowed: true;
      /** How many more hits the window allows. */
      remaining: number;
    }>
  | Readonly<{
      /** Whether the hit may go ahead. */
      allowed: false;
      /** How many seconds until the window ends. */
      retryAfterSeconds: number;
    }>;

/**
 * Counts hits against limits and says whether each may go ahead.
 *
 * @public
 */
export interface RateCounter {
  /**
   * Record one hit by `subject` against `limit` and say whether it may go ahead.
   *
   * @param limit - the limit to count against
   * @param subject - who is making the request
   * @returns whether it may go ahead, and how long to wait if not
   */
  check(limit: RateLimit, subject: string): Promise<RateDecision>;
}

/**
 * What the rate limiter reads the time from.
 *
 * @public
 */
export interface RateClock {
  /**
   * The time now, in whole seconds since 1970.
   *
   * @returns whole seconds since 1970
   */
  nowSeconds(): number;
}

/**
 * Where the counters live.
 *
 * @public
 */
export interface RateLimitStore {
  /**
   * Record a hit on `key` at `now` (seconds). A counter whose window has run
   * out starts again at one.
   *
   * @param key - the counter to hit
   * @param now - the current time in Unix seconds
   * @param windowSeconds - how long a window lasts
   * @returns the count, this hit included, and when its window opened
   */
  hit(
    key: string,
    now: number,
    windowSeconds: number,
  ): Promise<
    Readonly<{
      /** How many hits the window has had, this one included. */
      count: number;
      /** When the window opened, in Unix seconds. */
      windowStart: number;
    }>
  >;

  /**
   * Forget counters whose window opened before `before` (seconds).
   *
   * @param before - the cut-off, in Unix seconds
   * @returns a promise that resolves once the old counters are gone
   */
  purge(before: number): Promise<void>;
}

/** One counter held in memory. */
interface Counter {
  /** How many hits the window has had. */
  readonly count: number;
  /** When the window opened, in Unix seconds. */
  readonly windowStart: number;
}

/**
 * Counters in a plain `Map`: for one process, a test, or local development.
 *
 * @public
 */
export class MemoryRateLimitStore implements RateLimitStore {
  /** The counters, by key. */
  #counters: ReadonlyMap<string, Counter> = new Map<string, Counter>();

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
  ): Promise<Counter> {
    const current = this.#counters.get(key);
    const next: Counter =
      current && current.windowStart > now - windowSeconds
        ? { count: current.count + 1, windowStart: current.windowStart }
        : { count: 1, windowStart: now };
    this.#counters = new Map([...this.#counters, [key, next]]);
    return next;
  }

  /**
   * Forget counters whose window opened before `before` (seconds).
   *
   * @param before - the cut-off, in Unix seconds
   */
  public async purge(before: number): Promise<void> {
    this.#counters = new Map(
      [...this.#counters].filter(
        ([, counter]) => counter.windowStart >= before,
      ),
    );
  }
}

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
