/**
 * @packageDocumentation
 *
 * The pages anyone can see are the same for every signed-out visitor, so the
 * Worker keeps a copy of each at the edge and answers from it in a few
 * milliseconds, without waking the app. Anyone with a session cookie bypasses
 * this entirely and always gets the live, personal page. A deploy changes the
 * cache key (the version id is part of it), so a new release never serves HTML
 * that points at old, replaced scripts. A copy is not a way round the rate
 * limits: the request is counted first.
 */

import { replacingHeaders } from '../headers/replace';

/** A port at the end of a `Host` header value, such as `:8787`. */
const HOST_PORT_SUFFIX = /:\d+$/u;
/** A caller address in `127.0.0.0/8`, bare or IPv4-mapped. */
const LOOPBACK_IPV4_CALLER = /^(::ffff:)?127\./u;

/** The most query parameters a kept page may carry. */
const MAX_PARAMS = 8;
/** The longest value a parameter of a kept page may have. */
const MAX_VALUE_LENGTH = 64;
/** Addresses a developer reaches the Worker on; what they see is never kept. */
const LOCAL_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
]);

/** The kinds of response worth keeping. */
const STORABLE_TYPES: readonly string[] = ['text/html', 'application/rss+xml'];

/**
 * What an {@link EdgeCachePolicy} is built from.
 *
 * @public
 */
export interface EdgeCachePolicyOptions {
  /** The pages the edge may keep a copy of. */
  readonly pages: ReadonlySet<string>;
  /** The query parameter names a kept page may carry. */
  readonly queryParams: ReadonlySet<string>;
  /** How long the edge may keep a page before asking the app again, in seconds. */
  readonly ttlSeconds: number;
  /** The name of the cookie that carries a session, or undefined for an app with no sign-in. */
  readonly sessionCookie?: string;
  /** A name for the site, part of the keys of its copies. */
  readonly siteName: string;
}

/**
 * Decides what the edge may keep, and under what key.
 *
 * @public
 */
export class EdgeCachePolicy {
  /**
   * Make the policy.
   *
   * @param options - the pages, parameters and lifetime of this site's copies
   */
  public constructor(private readonly options: EdgeCachePolicyOptions) {}

  /**
   * Whether this request may be answered from (and added to) the edge copy: a
   * plain GET of one of the kept pages, with no query or only the allowed
   * parameters, from someone with no session, and not on a developer's own
   * machine.
   *
   * @param request - the incoming request
   * @returns `true` when this request may be answered from (and added to) the edge copy: a
   */
  public isCacheable(request: Request): boolean {
    if (request.method !== 'GET') {
      return false;
    }
    const url = new URL(request.url);
    if (!this.options.pages.has(url.pathname) || this.isLocal(request, url)) {
      return false;
    }
    if (this.allowedQuery(url) === null) {
      return false;
    }
    if (request.headers.has('authorization')) {
      return false;
    }
    // Any session cookie, valid or not, means "treat as someone's own page".
    const cookie = request.headers.get('cookie') ?? '';
    const { sessionCookie } = this.options;
    return sessionCookie === undefined || !cookie.includes(`${sessionCookie}=`);
  }

  /**
   * The cache key for a page at one release: the path and the allowed
   * parameters, sorted by name, so the order a caller wrote them in makes no
   * difference. Only for a request {@link EdgeCachePolicy.isCacheable} accepted.
   *
   * @param request - the incoming request
   * @param version - the release's version id
   * @returns the request used as the cache key
   */
  public keyFor(request: Request, version: string): Request {
    const url = new URL(request.url);
    const query = this.allowedQuery(url)?.toString() ?? '';
    const search = query ? `?${query}` : '';
    return new Request(
      `https://edge.${this.options.siteName.toLowerCase()}.invalid/${encodeURIComponent(version)}${url.pathname}${search}`,
    );
  }

  /**
   * A copy of the response fit to keep, or null if it isn't (an error, a
   * redirect, something that isn't a page or a feed, or anything that sets a
   * cookie). The copy is marked public so the edge cache accepts it.
   *
   * @param response - the app's response
   * @returns a copy fit to keep, or `null`
   */
  public storableCopy(response: Response): Response | null {
    if (
      response.status !== 200 ||
      response.headers.has('set-cookie') ||
      !STORABLE_TYPES.some((type) =>
        (response.headers.get('content-type') ?? '').startsWith(type),
      )
    ) {
      return null;
    }
    return new Response(response.clone().body, {
      status: response.status,
      statusText: response.statusText,
      headers: replacingHeaders(response.headers, {
        'Cache-Control': `public, max-age=${this.options.ttlSeconds}`,
      }),
    });
  }

  /**
   * Whether the request was made on a developer's own machine: to a local
   * address, or from a loopback address. `wrangler dev` rewrites both the
   * request's URL and its `Host` header to the address in the app's route, but
   * it still reports the caller as `::1` or `127.0.0.1` in `cf-connecting-ip`,
   * which Cloudflare sets itself and a visitor cannot choose.
   *
   * @param request - the incoming request
   * @param url - the address of the request
   * @returns `true` when the request was made on a developer's own machine: to a local
   */
  private isLocal(request: Request, url: URL): boolean {
    const host = (request.headers.get('host') ?? '')
      .toLowerCase()
      .replace(HOST_PORT_SUFFIX, '');
    const caller = request.headers.get('cf-connecting-ip') ?? '';
    return (
      LOCAL_HOSTS.has(url.hostname) ||
      LOCAL_HOSTS.has(host) ||
      caller === '::1' ||
      LOOPBACK_IPV4_CALLER.test(caller)
    );
  }

  /**
   * The query of a request reduced to what a kept page may carry, sorted by
   * name, or null if it carries anything else: a name that is not allowed, a
   * name given twice, a value over {@link MAX_VALUE_LENGTH} characters, or more
   * than {@link MAX_PARAMS} parameters. Refusing those keeps a caller from
   * making an unlimited number of copies.
   *
   * @param url - the address of the request
   * @returns the allowed parameters, sorted, or `null` when the query carries anything else
   */
  private allowedQuery(url: URL): URLSearchParams | null {
    const entries = [...url.searchParams];
    if (entries.length > MAX_PARAMS) {
      return null;
    }
    const names = entries.map(([name]) => name);
    if (
      new Set(names).size !== names.length ||
      entries.some(
        ([name, value]) =>
          !this.options.queryParams.has(name) ||
          value.length > MAX_VALUE_LENGTH,
      )
    ) {
      return null;
    }
    return new URLSearchParams(
      entries.toSorted(([a], [b]) => Number(a > b) - Number(a < b)),
    );
  }
}
