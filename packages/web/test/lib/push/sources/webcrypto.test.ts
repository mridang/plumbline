import { describe, expect, it } from '@jest/globals';

import {
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
} from '@/lib/push/sources/webcrypto';

describe('WebCryptoRandomSource', () => {
  it('gives as many bytes as asked for, different every time', () => {
    const source = new WebCryptoRandomSource();
    const first = source.bytes(16);
    expect(first).toHaveLength(16);
    expect([...source.bytes(16)]).not.toEqual([...first]);
  });
});

describe('WebCryptoKeyPairSource', () => {
  it('makes a P-256 key pair whose public half can be exported', async () => {
    const pair = await new WebCryptoKeyPairSource().generate();
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    expect(jwk.crv).toBe('P-256');
    expect(jwk.kty).toBe('EC');
  });
});
