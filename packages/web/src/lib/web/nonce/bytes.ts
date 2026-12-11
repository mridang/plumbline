/**
 * @packageDocumentation
 *
 * Where random bytes come from, as an interface and its Web Crypto implementation.
 */

/**
 * Where random bytes come from. Injected so the source can be fixed where a result must be exact.
 *
 * @public
 */
export interface ByteSource {
  /**
   * `length` random bytes.
   *
   * @param length - how many bytes
   * @returns random bytes
   */
  bytes(length: number): Uint8Array;
}

/**
 * Random bytes from Web Crypto, which is the same on Workers, Node and browsers.
 *
 * @public
 */
export class WebCryptoByteSource implements ByteSource {
  /**
   * `length` random bytes.
   *
   * @param length - how many bytes
   * @returns random bytes
   */
  public bytes(length: number): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(length));
  }
}
