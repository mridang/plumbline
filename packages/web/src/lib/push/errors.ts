/**
 * @packageDocumentation
 *
 * What goes wrong in Web Push, as errors a caller can tell apart. Each class sets its own `name`, so a log line or a `catch` can say which one it was.
 */

/**
 * Something went wrong sending or preparing a push.
 *
 * @public
 */
export class PushError extends Error {
  /** The name of this error, as logs show it. */
  public override readonly name: string = 'PushError';
}

/**
 * A subscription's keys cannot be used: the browser's key or auth secret is malformed.
 *
 * @public
 */
export class InvalidSubscriptionError extends PushError {
  /** The name of this error, as logs show it. */
  public override readonly name: string = 'InvalidSubscriptionError';
}

/**
 * The VAPID keys cannot be used to sign.
 *
 * @public
 */
export class InvalidVapidKeyError extends PushError {
  /** The name of this error, as logs show it. */
  public override readonly name: string = 'InvalidVapidKeyError';
}
