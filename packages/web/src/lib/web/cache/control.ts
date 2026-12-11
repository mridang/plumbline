/**
 * @packageDocumentation
 *
 * The caching rules a browser is told for each answer. They are applied in one
 * place, the Worker entry, so a new route can't forget them: personal pages are
 * never kept by a shared cache, a few small files may be kept for a day, and an
 * app can give any path a rule of its own.
 */

import { replacingHeaders } from '../headers/replace';

/**
 * What a {@link PageCacheControl} is built from.
 *
 * @public
 */
export interface PageCacheControlOptions {
  /** A rule for pages that differ from the default `private, no-cache`, keyed by path. */
  readonly rules?: Readonly<Record<string, string>>;
  /** The small files that rarely change, and for which a stale copy is harmless. */
  readonly rarelyChanging?: ReadonlySet<string>;
  /** Path prefixes whose responses the app never marks private, such as its API. */
  readonly uncachedPrefixes?: readonly string[];
}

/**
 * Sets the `Cache-Control` of the answers that want something other than what the app said.
 *
 * @public
 */
export class PageCacheControl {
  /**
   * Make the rules.
   *
   * @param options - the app's own rules
   */
  public constructor(private readonly options: PageCacheControlOptions = {}) {}

  /**
   * The `Cache-Control` a response for `pathname` should carry, or null when
   * the response's own is right.
   *
   * @param pathname - the path being answered
   * @param response - the app's response
   * @returns the rule, or `null` when the response's own is right
   */
  public ruleFor(pathname: string, response: Response): string | null {
    const rules = this.options.rules ?? {};
    // An app's own rule for a path wins over the defaults below.
    const own = Object.hasOwn(rules, pathname) ? rules[pathname] : undefined;
    if (own !== undefined) {
      return own;
    }
    if (this.options.rarelyChanging?.has(pathname)) {
      // Rarely changes, and a stale copy is harmless.
      return 'public, max-age=86400, stale-while-revalidate=604800';
    }
    const type = response.headers.get('content-type') ?? '';
    const isPage = type.startsWith('text/html');
    const ours = !(this.options.uncachedPrefixes ?? []).some((prefix) =>
      pathname.startsWith(prefix),
    );
    if (isPage && ours) {
      // Pages are personal, so a shared cache must not keep them; "no-cache"
      // (rather than Next's "no-store") still lets the back button restore a
      // page instantly while the browser checks for a newer one.
      return 'private, no-cache';
    }
    return null;
  }

  /**
   * The response with a better cache rule where it has one; a cache rule from here replaces whatever the response said.
   *
   * @param request - the incoming request
   * @param response - the app's response
   * @returns the response with its cache rule
   */
  public apply(request: Request, response: Response): Response {
    if (response.status === 101) {
      return response;
    }
    const rule = this.ruleFor(new URL(request.url).pathname, response);
    if (rule === null) {
      return response;
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: replacingHeaders(response.headers, { 'Cache-Control': rule }),
    });
  }
}
