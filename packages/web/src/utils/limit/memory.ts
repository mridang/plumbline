import type { RateLimitStore } from './types';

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
