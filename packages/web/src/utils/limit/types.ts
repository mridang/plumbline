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
