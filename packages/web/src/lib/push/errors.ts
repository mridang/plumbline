/**
 * @packageDocumentation
 *
 * What goes wrong in Web Push, as errors a caller can tell apart.
 */

/**
 * Something went wrong sending or preparing a push.
 *
 * @public
 */
export class PushError extends Error {
  /**
   * Make an error.
   *
   * @param message - what went wrong
   */
  public constructor(message: string) {
    super(message);
    this.name = 'PushError';
  }
}

/**
 * A subscription's keys cannot be used: the browser's key or auth secret is malformed.
 *
 * @public
 */
export class InvalidSubscriptionError extends PushError {
  /**
   * Make an error.
   *
   * @param message - which part of the subscription is wrong
   */
  public constructor(message: string) {
    super(message);
    this.name = 'InvalidSubscriptionError';
  }
}

/**
 * The VAPID keys cannot be used to sign.
 *
 * @public
 */
export class InvalidVapidKeyError extends PushError {
  /**
   * Make an error.
   *
   * @param message - which part of the key is wrong
   */
  public constructor(message: string) {
    super(message);
    this.name = 'InvalidVapidKeyError';
  }
}
