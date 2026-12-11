/**
 * @packageDocumentation
 *
 * The time, as something that can be handed to code instead of read from the
 * air. Code that needs the time takes a {@link Clock}; production passes the
 * {@link SystemClock}, and a test passes a {@link FixedClock}, which is a real
 * clock that stands still, so nothing needs faking.
 *
 * It is also how a page that draws times as words ("2 hours ago") reads the
 * time once and hands it down, so the browser draws the same words the server
 * did; reading the clock in the middle of a component would give each side its
 * own time.
 */

/**
 * A source of the current time.
 *
 * @public
 */
export interface Clock {
  /**
   * The time now, in milliseconds since 1970.
   *
   * @returns milliseconds since 1970
   */
  nowMs(): number;
  /**
   * The time now, in whole seconds since 1970.
   *
   * @returns whole seconds since 1970
   */
  nowSeconds(): number;
  /**
   * The time now, as an ISO 8601 timestamp.
   *
   * @returns an ISO 8601 timestamp
   */
  nowIso(): string;
}

/**
 * The real time.
 *
 * @public
 */
export class SystemClock implements Clock {
  /**
   * The time now, in milliseconds since 1970.
   *
   * @returns milliseconds since 1970
   */
  public nowMs(): number {
    return Date.now();
  }

  /**
   * The time now, in whole seconds since 1970.
   *
   * @returns whole seconds since 1970
   */
  public nowSeconds(): number {
    return Math.floor(this.nowMs() / 1000);
  }

  /**
   * The time now, as an ISO 8601 timestamp.
   *
   * @returns an ISO 8601 timestamp
   */
  public nowIso(): string {
    return new Date(this.nowMs()).toISOString();
  }
}

/**
 * A clock that says one moment until it is moved.
 *
 * @public
 */
export class FixedClock implements Clock {
  /**
   * Make a clock that stands still.
   *
   * @param ms - the moment it says, in milliseconds since 1970
   */
  public constructor(private ms: number) {}

  /**
   * The moment it says, in milliseconds since 1970.
   *
   * @returns milliseconds since 1970
   */
  public nowMs(): number {
    return this.ms;
  }

  /**
   * The moment it says, in whole seconds since 1970.
   *
   * @returns whole seconds since 1970
   */
  public nowSeconds(): number {
    return Math.floor(this.ms / 1000);
  }

  /**
   * The moment it says, as an ISO 8601 timestamp.
   *
   * @returns an ISO 8601 timestamp
   */
  public nowIso(): string {
    return new Date(this.ms).toISOString();
  }

  /**
   * Move the clock on by `milliseconds`.
   *
   * @param milliseconds - the length of time in milliseconds
   */
  public advance(milliseconds: number): void {
    this.ms += milliseconds;
  }
}

/**
 * The clock the app runs on.
 *
 * @public
 */
export const systemClock: Clock = new SystemClock();
