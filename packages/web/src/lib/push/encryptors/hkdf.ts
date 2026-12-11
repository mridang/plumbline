/**
 * @packageDocumentation
 *
 * HKDF (RFC 5869) over HMAC-SHA-256, built on Web Crypto. Web Crypto's own HKDF needs a CryptoKey and does not expose the intermediate pseudo-random key that RFC 8291 threads between its two HKDF chains, so the derivation is written out here.
 */

import { buffers } from '@/utils/buffers';

/**
 * HKDF with HMAC-SHA-256. Its `derive` produces at most one block of output (32 bytes), which is all RFC 8291 and RFC 8188 need.
 *
 * @public
 */
export class Hkdf {
  /**
   * HKDF extract and a single expand step: the output is T(1), so `length` must not exceed 32.
   *
   * @param salt - the HKDF salt
   * @param ikm - the input keying material
   * @param info - the context bytes
   * @param length - how many bytes to derive, at most 32
   * @returns `length` bytes of output keying material
   */
  public async derive(
    salt: Uint8Array,
    ikm: Uint8Array,
    info: Uint8Array,
    length: number,
  ): Promise<Uint8Array> {
    const prk = await this.hmac(salt, ikm);
    const block = await this.hmac(
      prk,
      buffers.concat(info, Uint8Array.of(0x01)),
    );
    return block.slice(0, length);
  }

  /**
   * HMAC-SHA-256 of `data` under `key`.
   *
   * @param key - the HMAC key
   * @param data - what to sign
   * @returns the HMAC-SHA-256 of the data
   */
  public async hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      buffers.source(key),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    return new Uint8Array(
      await crypto.subtle.sign('HMAC', cryptoKey, buffers.source(data)),
    );
  }
}
