/**
 * @packageDocumentation
 *
 * Where random bytes and fresh keys come from. Injected into the encryptor so that the same code that runs in production can be run against the published test vectors, with the salt and key those vectors fix.
 */

/**
 * @packageDocumentation
 *
 * Where random bytes and fresh keys come from. Injected into the encryptor so
 * that the same code that runs in production can be run against the published
 * test vectors, with the salt and key those vectors fix.
 */

/**
 * Where random bytes come from.
 *
 * @public
 */
export interface RandomSource {
  /**
   * `length` random bytes.
   *
   * @param length - how many bytes
   * @returns random bytes
   */
  bytes(length: number): Uint8Array;
}

/**
 * Where the one-message ECDH key pair comes from.
 *
 * @public
 */
export interface KeyPairSource {
  /**
   * A fresh P-256 ECDH key pair, extractable so its public half can be sent.
   *
   * @returns a P-256 key pair
   */
  generate(): Promise<CryptoKeyPair>;
}
