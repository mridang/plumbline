import { base64 } from '@/utils/base64';
import type { KeyPairSource, RandomSource } from '@/lib/push/sources/random';

/** Random bytes that are the same every time: the published test vectors fix the salt. */
export class FixedRandomSource implements RandomSource {
  public constructor(private readonly fixed: Uint8Array) {}

  public bytes(length: number): Uint8Array {
    if (this.fixed.length !== length) {
      throw new Error(
        `the fixed bytes are ${this.fixed.length} long, not ${length}`,
      );
    }
    return this.fixed;
  }
}

/** The JWK of a P-256 key from its raw public point and, for a private key, its scalar. */
function jwkOf(publicKey: string, privateKey?: string): JsonWebKey {
  const point = base64.decodeUrl(publicKey);
  return {
    kty: 'EC',
    crv: 'P-256',
    x: base64.encodeUrl(point.slice(1, 33)),
    y: base64.encodeUrl(point.slice(33, 65)),
    ...(privateKey === undefined ? {} : { d: privateKey }),
    ext: true,
  };
}

/** The one key pair a published test vector fixes, made from its raw public point and private scalar. */
export class FixedKeyPairSource implements KeyPairSource {
  public constructor(
    private readonly publicKey: string,
    private readonly privateKey: string,
  ) {}

  public async generate(): Promise<CryptoKeyPair> {
    const algorithm = { name: 'ECDH', namedCurve: 'P-256' };
    return {
      publicKey: await crypto.subtle.importKey(
        'jwk',
        jwkOf(this.publicKey),
        algorithm,
        true,
        [],
      ),
      privateKey: await crypto.subtle.importKey(
        'jwk',
        jwkOf(this.publicKey, this.privateKey),
        algorithm,
        true,
        ['deriveBits'],
      ),
    };
  }
}
