import { createHmac, hkdfSync } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';

import { Hkdf } from '@/lib/push/encryptors/hkdf';

const hkdf = new Hkdf();

/**
 * Text as bytes.
 *
 * @param text - the text
 * @returns its UTF-8 bytes
 */
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('Hkdf.hmac', () => {
  it('is HMAC-SHA-256 of the data under the key', async () => {
    const data = 'The quick brown fox jumps over the lazy dog';
    expect(await hkdf.hmac(bytes('key'), bytes(data))).toEqual(
      new Uint8Array(createHmac('sha256', 'key').update(data).digest()),
    );
  });
});

describe('Hkdf.derive', () => {
  it.each([12, 16, 32])(
    'derives %i bytes as the RFC 5869 HKDF of Node does',
    async (length) => {
      const salt = bytes('salt');
      const ikm = bytes('input keying material');
      const info = bytes('context');
      expect(await hkdf.derive(salt, ikm, info, length)).toEqual(
        new Uint8Array(hkdfSync('sha256', ikm, salt, info, length)),
      );
    },
  );
});
