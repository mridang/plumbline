/**
 * @packageDocumentation
 *
 * The static files the shell serves itself: a few paths (icons, install
 * screenshots, the service worker) are routed through the Worker, which asks
 * the platform's asset store for the file and sets the headers itself, so no
 * `_headers` file has to repeat them. The store is injected, so nothing here
 * knows where the files live. Only the paths that have a rule are served this
 * way; everything else stays with the platform.
 */

import { replacingHeaders } from './headers/replace';

/** What the shell does for the files under one path. */
export interface AssetRule {
  /** The path: an exact one (`/sw.js`) or a folder (`/icons/*`). */
  readonly pattern: string;
  /** The `Cache-Control` of the files. */
  readonly cacheControl: string;
  /** The `Cross-Origin-Resource-Policy` of the files; the default of the security headers when absent. */
  readonly crossOriginResourcePolicy?: string;
}

/** What the asset answers are made from. */
export interface StaticAssetsOptions<Env> {
  /**
   * Fetch a file from the platform's asset store.
   *
   * @param request - the request for the file
   * @param env - the Worker's environment
   * @returns the file's response
   */
  readonly fetcher: (request: Request, env: Env) => Promise<Response>;
  /** The paths served this way, and the cache and resource policy of each. */
  readonly rules: readonly AssetRule[];
}

/** The security headers the files get, which the Worker gives its pages too. */
export interface StaticAssetsDeps {
  /** The headers every response carries. */
  readonly securityHeaders: Readonly<Record<string, string>>;
  /** The `Cross-Origin-Resource-Policy` of a file with no rule of its own. */
  readonly defaultResourcePolicy: string;
}

/**
 * Whether a path is matched by a rule's pattern.
 *
 * @param pattern - an exact path, or a folder ending in `/*`
 * @param pathname - the path of the request
 * @returns `true` when the rule covers the path
 */
function matches(pattern: string, pathname: string): boolean {
  return pattern.endsWith('/*')
    ? pathname.startsWith(pattern.slice(0, -1))
    : pathname === pattern;
}

/**
 * Answers requests for the files that have a rule from the asset store, with
 * the security headers and the rule's own cache and resource policy.
 *
 * @public
 */
export class StaticAssets<Env> {
  /**
   * Make the answerer.
   *
   * @param options - the asset store and the rules
   * @param deps - the security headers the files carry
   */
  public constructor(
    private readonly options: StaticAssetsOptions<Env>,
    private readonly deps: StaticAssetsDeps,
  ) {}

  /**
   * The answer to a request for one of the files.
   *
   * @param request - the incoming request
   * @param env - the Worker's environment
   * @returns the file with its headers, or `undefined` when no rule covers the request
   */
  public async answer(
    request: Request,
    env: Env,
  ): Promise<Response | undefined> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return undefined;
    }
    const { pathname } = new URL(request.url);
    const rule = this.options.rules.find((r) => matches(r.pattern, pathname));
    if (!rule) {
      return undefined;
    }
    const file = await this.options.fetcher(request, env);
    // A file that is missing or moved must not be kept by caches as if it were the file.
    const kept = file.ok;
    return new Response(file.body, {
      status: file.status,
      statusText: file.statusText,
      headers: replacingHeaders(file.headers, {
        ...this.deps.securityHeaders,
        'Cross-Origin-Resource-Policy':
          rule.crossOriginResourcePolicy ?? this.deps.defaultResourcePolicy,
        ...(kept ? { 'Cache-Control': rule.cacheControl } : {}),
      }),
    });
  }
}
