/**
 * @packageDocumentation
 *
 * The response headers every page and API answer carries so that browsers
 * protect the person using the site: no content sniffing, HTTPS only, no
 * framing, no powerful features, and a say in which other sites may embed it.
 * They are added in one place, by {@link SecurityHeaders.apply}, so a new route
 * cannot forget them. Caching is not a security header and is not handled here.
 */

import { SECURITY_HEADERS } from './defaults';
import type { ReportingEndpoints } from '../policy/reporting';

/** The opener policy that keeps other windows out. */
const ISOLATED_OPENER = 'same-origin';

/**
 * What a {@link SecurityHeaders} is built from.
 *
 * @public
 */
export interface SecurityHeadersOptions {
  /** Where violation reports go; announced in `Reporting-Endpoints`. */
  readonly reporting: ReportingEndpoints;
  /** The headers to send; {@link SECURITY_HEADERS} unless the app needs others. */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * The files other sites may load on purpose (icons, `robots.txt`, a badge).
   * They get `Cross-Origin-Resource-Policy: cross-origin` and are not marked
   * `noindex`. Nothing matches unless given.
   */
  readonly openFiles?: RegExp;
  /** The pages search engines may index. Everything else is marked `noindex`. */
  readonly publicPages?: ReadonlySet<string>;
  /**
   * Paths that must not cut other windows off, because a popup finishes its
   * work through the window that opened it (an OAuth approval screen).
   */
  readonly openerPaths?: readonly string[];
}

/** One response header: its name and value. */
type HeaderPair = [string, string];

/**
 * Adds a site's security headers to its responses.
 *
 * @public
 */
export class SecurityHeaders {
  /** The headers sent with every response. */
  private readonly headers: Readonly<Record<string, string>>;

  /**
   * Make the headers for a site.
   *
   * @param options - what the headers say beyond the defaults
   */
  public constructor(private readonly options: SecurityHeadersOptions) {
    this.headers = options.headers ?? SECURITY_HEADERS;
  }

  /**
   * The `Cross-Origin-Resource-Policy` for a path.
   *
   * @param pathname - the path of the request
   * @returns `cross-origin` for an open file, otherwise `same-site`
   */
  public resourcePolicyFor(pathname: string): string {
    return this.isOpenFile(pathname) ? 'cross-origin' : 'same-site';
  }

  /**
   * The `Cross-Origin-Opener-Policy` for a path: the configured one everywhere
   * but the paths that must stay reachable from the window that opened them.
   *
   * @param pathname - the path of the request
   * @returns the opener policy for the path
   */
  public openerPolicyFor(pathname: string): string {
    return (this.options.openerPaths ?? []).includes(pathname)
      ? 'unsafe-none'
      : (this.headers['Cross-Origin-Opener-Policy'] ?? ISOLATED_OPENER);
  }

  /**
   * The response with the security headers added, except where the response set
   * its own (a page that needs a different framing rule keeps it). Crawlers are
   * told not to index anything that is not a public page or an open file.
   *
   * @param request - the incoming request
   * @param response - the app's response
   * @returns the response with the security headers
   */
  public apply(request: Request, response: Response): Response {
    // An upgrade has no headers we may change, and no body to protect.
    if (response.status === 101) {
      return response;
    }
    const { pathname } = new URL(request.url);
    const leftAlone =
      (this.options.publicPages?.has(pathname) ?? false) ||
      this.isOpenFile(pathname);
    const candidates: HeaderPair[] = [
      ...Object.entries(this.headers).map(([name, value]): HeaderPair => [
        name,
        name === 'Cross-Origin-Opener-Policy'
          ? this.openerPolicyFor(pathname)
          : value,
      ]),
      ['Cross-Origin-Resource-Policy', this.resourcePolicyFor(pathname)],
      // Tells the browser where the policies' `report-to` reports go.
      ['Reporting-Endpoints', this.options.reporting.header()],
      // Whatever the page itself says, tell crawlers not to index or follow it.
      ...(leftAlone
        ? []
        : [['X-Robots-Tag', 'noindex, nofollow'] satisfies HeaderPair]),
    ];
    const added = candidates.filter(([name]) => !response.headers.has(name));
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: new Headers([...response.headers, ...added]),
    });
  }

  /**
   * Whether other sites may load the file at `pathname` on purpose.
   *
   * @param pathname - the path of the request
   * @returns `true` when other sites may load the file at `pathname` on purpose
   */
  isOpenFile(pathname: string): boolean {
    return this.options.openFiles?.test(pathname) ?? false;
  }
}
