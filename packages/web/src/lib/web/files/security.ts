/**
 * @packageDocumentation
 *
 * `/.well-known/security.txt` (RFC 9116): who to tell about a security problem,
 * where the disclosure policy is, and until when this information can be
 * trusted.
 */

/** What the file says. */
export interface SecurityTxtOptions {
  /** The site's public address, with no trailing slash. */
  readonly origin: string;
  /** Who to tell, such as `mailto:security@example.com`. */
  readonly contact: string;
  /** The address of the disclosure policy. */
  readonly policy: string;
  /** How many days the file claims to be valid; 180 by default. */
  readonly validDays?: number;
}

/** The days the file claims to be valid unless told otherwise: under a year, as RFC 9116 section 2.5.5 recommends. */
export const DEFAULT_VALID_DAYS = 180;

/**
 * The security contact file of a site. It is written fresh for each request
 * with an expiry always ahead of today, so a site that is abandoned goes stale
 * on its own.
 *
 * @public
 */
export class SecurityTxt {
  /** How many days the file claims to be valid. */
  public readonly validDays: number;

  /**
   * Make the file.
   *
   * @param options - what the file says
   */
  public constructor(private readonly options: SecurityTxtOptions) {
    this.validDays = options.validDays ?? DEFAULT_VALID_DAYS;
  }

  /**
   * The file's text.
   *
   * @param now - the time the file is written
   * @returns the text, valid for {@link SecurityTxt.validDays} days from `now`
   */
  public text(now: Date): string {
    return [
      `Contact: ${this.options.contact}`,
      `Expires: ${new Date(now.getTime() + this.validDays * 86_400_000).toISOString()}`,
      'Preferred-Languages: en',
      `Canonical: ${this.options.origin}/.well-known/security.txt`,
      `Policy: ${this.options.policy}`,
      '',
    ].join('\n');
  }
}
