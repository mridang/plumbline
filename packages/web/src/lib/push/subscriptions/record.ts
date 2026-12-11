/**
 * @packageDocumentation
 *
 * A browser's subscription, as it is stored: the shape the browser sends, the data one delivery needs.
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
