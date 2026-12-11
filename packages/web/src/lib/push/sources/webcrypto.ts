/**
 * @packageDocumentation
 *
 * Random bytes and key pairs from Web Crypto, which is the same on Workers, Node and browsers.
 */

import type { KeyPairSource, RandomSource } from './random';

/**
 * Random bytes from Web Crypto.
 *
 * @public
 */
export class WebCryptoRandomSource implements RandomSource {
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

/**
 * Fresh P-256 key pairs from Web Crypto.
 *
 * @public
 */
export class WebCryptoKeyPairSource implements KeyPairSource {
  /**
   * A fresh P-256 ECDH key pair.
   *
   * @returns a P-256 key pair
   */
  public async generate(): Promise<CryptoKeyPair> {
    return crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    );
  }
}
