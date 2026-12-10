/**
 * @packageDocumentation
 *
 * Makes nonces of random bytes written as base64. A fresh one is made for every response; a nonce that stayed the same would be a password everyone knows.
 */

import { base64 } from '@/utils/base64';
import { WebCryptoByteSource } from './bytes';
import type { ByteSource } from './bytes';
import type { NonceSource } from './source';

/**
 * Makes nonces of 16 random bytes, written as base64.
 *
 * @public
 */
export class RandomNonceSource implements NonceSource {
  /**
   * Make a nonce source.
   *
   * @param bytes - where the random bytes come from
   * @param length - how many bytes a nonce has
   */
  public constructor(
    private readonly bytes: ByteSource = new WebCryptoByteSource(),
    private readonly length = 16,
  ) {}

  /**
   * A fresh nonce.
   *
   * @returns a base64 nonce
   */
  public generate(): string {
    return base64.encode(this.bytes.bytes(this.length));
  }
}
