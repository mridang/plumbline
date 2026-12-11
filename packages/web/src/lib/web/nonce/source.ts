/**
 * @packageDocumentation
 *
 * What makes the one-time number (nonce) a Content Security Policy names, as an interface.
 */

/**
 * Something that makes nonces.
 *
 * @public
 */
export interface NonceSource {
  /**
   * A fresh, unguessable nonce.
   *
   * @returns a nonce
   */
  generate(): string;
}
