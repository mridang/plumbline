/**
 * @packageDocumentation
 *
 * A browser's subscription, as it is stored.
 */

/**
 * @packageDocumentation
 *
 * The data that moves through the Web Push library: the subscription shape sent
 * by the browser, the message, the result of one delivery, and the store the
 * app provides.
 */

/**
 * A browser's subscription, as it is stored.
 *
 * @public
 */
export interface PushSubscriptionRecord {
  /** The push service's address for this browser. */
  readonly endpoint: string;
  /** The browser's public key (uncompressed P-256 point, base64url). */
  readonly p256dh: string;
  /** The browser's 16-byte auth secret, base64url. */
  readonly auth: string;
}
