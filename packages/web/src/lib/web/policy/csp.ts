/**
 * @packageDocumentation
 *
 * The Content Security Policy: the browser's own list of what a page may load
 * and run. It is what stops a script injected into a page (through some future
 * bug) from running at all.
 *
 * Scripts are allowed only if they carry the response's one-time nonce, which
 * Next.js puts on the scripts and styles it writes when it finds the nonce in
 * the policy on the incoming request. `strict-dynamic` then lets those scripts
 * load the others they need. Nothing else may run, and nothing may be framed,
 * embedded or sent anywhere but this site.
 */

import type { ReportingEndpoints } from './reporting';

/** Finds the nonce in a policy. */
const NONCE_OF_PATTERN = /'nonce-([^']+)'/u;

/**
 * Which kind of page a policy is for: an ordinary one, or a page whose form is
 * answered with a redirect to another site (an OAuth approval screen).
 * @public
 */
export type CspSurface = 'standard' | 'redirecting-form';

/**
 * What a {@link ContentSecurityPolicy} is built from.
 *
 * @public
 */
export interface ContentSecurityPolicyOptions {
  /** Where violation reports go; the policy names this group and address. */
  readonly reporting: ReportingEndpoints;
  /** Outside places a page may load pictures from, besides this site and `data:`. */
  readonly imgSources?: readonly string[];
  /** Directives only this app adds, written whole (`frame-src https://x.test`). */
  readonly extraDirectives?: readonly string[];
  /**
   * Paths whose form posts are answered with a redirect to another site. A
   * browser checks a form's redirects against `form-action`, so listing
   * `'self'` there would stop it sending the person back to the app they just
   * approved; these pages name no `form-action` and rely on the endpoint's own
   * same-origin check instead.
   */
  readonly redirectingFormPaths?: readonly string[];
}

/**
 * Builds the policy for a response, and reads a nonce back out of one.
 *
 * @public
 */
export class ContentSecurityPolicy {
  /**
   * Make the policy builder.
   *
   * @param options - what this site's policy names beyond its own origin
   */
  public constructor(private readonly options: ContentSecurityPolicyOptions) {}

  /**
   * The policy for one response, carrying that response's nonce. No page may be
   * framed by anyone, this site included (`frame-ancestors 'none'`).
   *
   * @param nonce - this response's nonce
   * @param surface - which kind of page the policy is for
   * @returns the policy text
   */
  public build(nonce: string, surface: CspSurface = 'standard'): string {
    const redirecting = surface === 'redirecting-form';
    return [
      // Deny anything not named below; every kind of load the site needs is listed.
      "default-src 'none'",
      // `'self'` only matters to browsers too old to know strict-dynamic.
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
      `style-src 'self' 'nonce-${nonce}'`,
      ['img-src', "'self'", 'data:', ...(this.options.imgSources ?? [])].join(
        ' ',
      ),
      "font-src 'self'",
      "connect-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "media-src 'none'",
      "object-src 'none'",
      "frame-src 'none'",
      "base-uri 'self'",
      ...(redirecting ? [] : ["form-action 'self'"]),
      "frame-ancestors 'none'",
      'upgrade-insecure-requests',
      ...(this.options.extraDirectives ?? []),
      ...this.options.reporting.directives(),
    ].join('; ');
  }

  /**
   * The kind of policy a path gets.
   *
   * @param pathname - the path of the request
   * @returns the kind of policy the path gets
   */
  public surfaceFor(pathname: string): CspSurface {
    return (this.options.redirectingFormPaths ?? []).includes(pathname)
      ? 'redirecting-form'
      : 'standard';
  }

  /**
   * The policy for the page at `pathname`, carrying `nonce`.
   *
   * @param nonce - this response's nonce
   * @param pathname - the path of the request
   * @returns the policy text
   */
  public buildFor(nonce: string, pathname: string): string {
    return this.build(nonce, this.surfaceFor(pathname));
  }

  /**
   * The nonce in a policy, if it carries one.
   *
   * @param policy - a policy text
   * @returns the nonce, or `undefined` when the policy carries none
   */
  public static nonceOf(policy: string): string | undefined {
    return NONCE_OF_PATTERN.exec(policy)?.[1];
  }
}
