/**
 * @packageDocumentation
 *
 * A scan's id: the address being scanned and when the scan ends, signed with
 * the app's `SCAN_SECRET` so nobody can make one up. Nothing is stored; the id
 * carries all there is to know, and the signature proves the app issued it.
 * Only a holder of a live id may have the scanner container run a scan, so a
 * run cannot be had without first asking for a scan, which is rate limited,
 * and stops being accepted when the scan ends.
 */

import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import { SCAN_LIFETIME_SECONDS } from './model';
import type { ScanClaim, ScanResource } from './model';
import type { ScanSecret } from './ports';
import type { Clock } from '@/utils/clock';

/**
 * The HMAC key for a secret.
 *
 * @param secret - the app's scan secret
 * @returns a key that signs and verifies
 */
async function keyFor(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * The claim a payload carries.
 *
 * @param payload - the decoded payload bytes
 * @returns the claim, or null when the payload is not the JSON an id carries
 */
function claimOf(payload: Uint8Array): ScanClaim | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(payload));
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const address = 'u' in value ? value.u : undefined;
    const expiry = 'e' in value ? value.e : undefined;
    return typeof address === 'string' && typeof expiry === 'number'
      ? { url: address, expiresAt: new Date(expiry * 1000) }
      : null;
  } catch {
    return null;
  }
}

/**
 * Issues and reads scan ids, signed with the app's scan secret. Without a
 * secret nothing can be issued or read, which is how an app with scans not
 * set up says so.
 */
export class TokensService {
  readonly #secret: ScanSecret;
  readonly #clock: Clock;

  /**
   * Make the service.
   *
   * @param secret - the app's `SCAN_SECRET`; none means scans are not set up
   * @param clock - where the time comes from
   */
  public constructor(secret: ScanSecret, clock: Clock) {
    this.#secret = secret;
    this.#clock = clock;
  }

  /**
   * Whether the server has a scan secret, so ids can be issued and read.
   *
   * @returns true when a secret is set
   */
  public get configured(): boolean {
    return Boolean(this.#secret);
  }

  /**
   * The id of a new scan of `url`, signed with the secret, ending
   * {@link SCAN_LIFETIME_SECONDS} after now.
   *
   * @param url - the canonical address being scanned
   * @returns the id and what it claims
   */
  public async issue(
    url: string,
  ): Promise<{ readonly id: string; readonly claim: ScanClaim }> {
    const expiry = this.#clock.nowSeconds() + SCAN_LIFETIME_SECONDS;
    const payload = new TextEncoder().encode(
      JSON.stringify({ u: url, e: expiry }),
    );
    const signature = await crypto.subtle.sign(
      'HMAC',
      await keyFor(this.#secret ?? ''),
      buffers.source(payload),
    );
    return {
      id: `${base64.encodeUrl(payload)}.${base64.encodeUrl(new Uint8Array(signature))}`,
      claim: { url, expiresAt: new Date(expiry * 1000) },
    };
  }

  /**
   * A scan as the API shows it.
   *
   * @param issued - the id and what it says
   * @returns the resource
   */
  public resource(
    issued: Readonly<{ id: string; claim: ScanClaim }>,
  ): ScanResource {
    return {
      id: issued.id,
      url: issued.claim.url,
      expires_at: issued.claim.expiresAt.toISOString(),
    };
  }

  /**
   * What a scan id says, or null when it is not one this app signed or the
   * scan has ended. The signature is checked by Web Crypto, which compares in
   * constant time.
   *
   * @param id - the id from the path
   * @returns the claim, or null when the id is forged, malformed or expired
   */
  public async read(id: string): Promise<ScanClaim | null> {
    const [payloadText, signatureText, extra] = id.split('.');
    if (!payloadText || !signatureText || extra !== undefined) {
      return null;
    }
    const decoded = (() => {
      try {
        return [
          base64.decodeUrl(payloadText),
          base64.decodeUrl(signatureText),
        ] as const;
      } catch {
        return null;
      }
    })();
    if (!decoded) {
      return null;
    }
    const [payload, signature] = decoded;
    const genuine = await crypto.subtle.verify(
      'HMAC',
      await keyFor(this.#secret ?? ''),
      buffers.source(signature),
      buffers.source(payload),
    );
    if (!genuine) {
      return null;
    }
    const claim = claimOf(payload);
    return claim && claim.expiresAt.getTime() > this.#clock.nowMs()
      ? claim
      : null;
  }
}
