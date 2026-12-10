/**
 * @packageDocumentation
 *
 * Signs the VAPID JWT with ES256 under the application server's key, using Web Crypto, with a base64url uncompressed-point public key.
 */

import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import { InvalidVapidKeyError } from '../errors';
import type { Clock } from '@/utils/clock';
import type { VapidConfig, VapidSigner } from './signer';

/**
 * Signs with the ES256 key of one {@link VapidConfig}.
 *
 * @public
 */
export class Es256VapidSigner implements VapidSigner {
  /**
   * Make a signer.
   *
   * @param config - the application server's key and contact
   * @param clock - where the token's expiry is counted from
   */
  public constructor(
    private readonly config: VapidConfig,
    private readonly clock: Clock,
  ) {}

  /**
   * The `Authorization: vapid t=<jwt>, k=<publicKey>` value for `audience`.
   *
   * @param audience - the push service's origin
   * @returns the `Authorization` header value
   */
  public async authorize(audience: string): Promise<string> {
    const claims = {
      aud: audience,
      sub: this.config.subject,
      exp: this.clock.nowSeconds() + TOKEN_LIFETIME_SECONDS,
    };
    const header = base64.encodeUrl(
      new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
    );
    const payload = base64.encodeUrl(
      new TextEncoder().encode(JSON.stringify(claims)),
    );
    const signingInput = `${header}.${payload}`;
    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      await this.privateKey(),
      buffers.source(new TextEncoder().encode(signingInput)),
    );
    const jwt = `${signingInput}.${base64.encodeUrl(new Uint8Array(signature))}`;
    return `vapid t=${jwt}, k=${this.config.publicKey}`;
  }

  /**
   * Import the base64url P-256 `d` value as a CryptoKey usable for ECDSA
   * signing. Web Crypto only accepts JWK or PKCS#8, so the JWK is rebuilt from
   * the public key's uncompressed point and the private scalar.
   *
   * @returns the key to sign with
   */
  private async privateKey(): Promise<CryptoKey> {
    const publicKeyBytes = base64.decodeUrl(this.config.publicKey);
    if (publicKeyBytes.length !== 65 || publicKeyBytes[0] !== 0x04) {
      throw new InvalidVapidKeyError(
        'VAPID public key must be a 65-byte uncompressed P-256 point starting with 0x04',
      );
    }
    const jwk: JsonWebKey = {
      kty: 'EC',
      crv: 'P-256',
      x: base64.encodeUrl(publicKeyBytes.slice(1, 33)),
      y: base64.encodeUrl(publicKeyBytes.slice(33, 65)),
      d: this.config.privateKey,
      ext: true,
    };
    return crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
  }
}

/** How long a token lives: 12 hours, well below the spec's 24-hour ceiling. */
const TOKEN_LIFETIME_SECONDS = 12 * 3600;
