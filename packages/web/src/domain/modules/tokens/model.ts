/**
 * @packageDocumentation
 *
 * What a scan's id says and how long it lives. The id is
 * `<payload>.<signature>`, both base64url: the payload is the JSON
 * `{"u": url, "e": expiry in epoch seconds}` and the signature its
 * HMAC-SHA256.
 */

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
