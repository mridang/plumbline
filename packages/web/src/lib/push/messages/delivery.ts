/**
 * @packageDocumentation
 *
 * The outcome of one delivery attempt.
 */

/**
 * Outcome of one delivery attempt.
 *
 * @public
 */
export interface DeliveryResult {
  /** The subscription's push service address. */
  readonly endpoint: string;
  /** The HTTP status the push service answered with. */
  readonly status: number;

  /**
   * `true` when the push endpoint signalled the subscription is gone
   * (HTTP 404/410) and we should drop it from the store.
   */
  readonly gone: boolean;
}
