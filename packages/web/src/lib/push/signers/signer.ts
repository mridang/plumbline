/**
 * @packageDocumentation
 *
 * The VAPID identity (RFC 8292) the push service authenticates the sender with, and the interface of something that signs with it.
 */

/**
 * VAPID identity configuration.
 *
 * @public
 */
export interface VapidConfig {
  /** Application server public key (uncompressed P-256, base64url). */
  readonly publicKey: string;
  /** Application server private key (`d` scalar, base64url). */
  readonly privateKey: string;
  /** `mailto:` or `https://` contact URL the push service can reach. */
  readonly subject: string;
}

/**
 * Signs the `Authorization` header of a push request.
 *
 * @public
 */
export interface VapidSigner {
  /**
   * The `Authorization: vapid t=<jwt>, k=<publicKey>` value for a push service at `audience` (its origin).
   *
   * @param audience - the origin of the push service
   * @returns the `Authorization` header value
   */
  authorize(audience: string): Promise<string>;
}
