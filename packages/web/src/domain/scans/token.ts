/**
 * @packageDocumentation
 *
 * A scan's id: the address being scanned and when the scan ends, signed with
 * the app's `SCAN_SECRET` so nobody can make one up. Nothing is stored; the id
 * carries all there is to know, and the signature proves the app issued it.
 * Only a holder of a live id may have the scanner container run a scan (see
 * `run.ts`), so a run cannot be had without first asking for a scan, which is
 * rate limited, and stops being accepted when the scan ends.
 *
 * The id is `<payload>.<signature>`, both base64url: the payload is the JSON
 * `{"u": url, "e": expiry in epoch seconds}` and the signature its HMAC-SHA256.
 */

import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import type { Clock } from '@/utils/clock';

/** How long a scan may go on fetching, in seconds. */
export const SCAN_LIFETIME_SECONDS = 600;

/** A scan, as its id describes it. */
export interface ScanClaim {
  /** The address being scanned. */
  readonly url: string;
  /** When the scan ends. */
  readonly expiresAt: Date;
}

/** A scan as the API shows it. */
export interface ScanResource {
  readonly id: string;
  readonly url: string;
  readonly expires_at: string;
}

/** The HMAC key for `secret`. */
async function keyFor(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** The payload's fields, when it is the JSON an id carries. */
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

/** Issues and reads scan ids, signed with the app's scan secret. */
export class ScanTokenService {
  readonly #secret: string | undefined;
  readonly #clock: Clock;

  /**
   * Make the service.
   *
   * @param secret - the app's `SCAN_SECRET`; none means scans are not set up
   * @param clock - where the time comes from
   */
  public constructor(secret: string | undefined, clock: Clock) {
    this.#secret = secret;
    this.#clock = clock;
  }

  /** Whether the server has a scan secret, so ids can be issued and read. */
  public get configured(): boolean {
    return Boolean(this.#secret);
  }

  /**
   * The id of a new scan of `url`, signed with the secret, ending
   * {@link SCAN_LIFETIME_SECONDS} after now.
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
