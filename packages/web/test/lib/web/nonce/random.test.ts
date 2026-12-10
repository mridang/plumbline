import { describe, expect, it } from '@jest/globals';

import { RandomNonceSource } from '@/lib/web/nonce/random';
import { WebCryptoByteSource } from '@/lib/web/nonce/bytes';
import type { ByteSource } from '@/lib/web/nonce/bytes';

const IS_BASE64 = /^[A-Za-z0-9+/]+=*$/u;

/** Bytes that count up from zero, so a nonce can be written out exactly. */
class CountingBytes implements ByteSource {
  public bytes(length: number): Uint8Array {
    return Uint8Array.from({ length }, (_, index) => index);
  }
}

describe('RandomNonceSource', () => {
  it('is base64 of 16 bytes, and different every time', () => {
    const nonces = new RandomNonceSource();
    const first = nonces.generate();
    expect(Buffer.from(first, 'base64')).toHaveLength(16);
    expect(first).toMatch(IS_BASE64);
    expect(nonces.generate()).not.toBe(first);
  });

  it('writes the bytes it was given as base64', () => {
    expect(new RandomNonceSource(new CountingBytes(), 4).generate()).toBe(
      Buffer.from([0, 1, 2, 3]).toString('base64'),
    );
  });
});

describe('WebCryptoByteSource', () => {
  it('gives as many bytes as asked for', () => {
    expect(new WebCryptoByteSource().bytes(32)).toHaveLength(32);
  });
});
