/**
 * @packageDocumentation
 *
 * How the Worker answers a request, kept out of `src/worker.ts` (which cannot be
 * type-checked, because the app it forwards to is generated at build time) so
 * that it can be checked and tested. The work is the `WebShell` of `lib/web`,
 * set up here with this app's own protections (see `protections.ts`): rate
 * limits, the standard files, the edge cache, the security and cache headers.
 * What an app counts against its rate limits is in its own `extras.ts`.
 */

import { CloudflareAssets, WorkersCacheProvider } from '@/lib/cloudflare';
import { SECURITY_HEADERS, StaticAssets, WebShell } from '@/lib/web';
import { errorContext } from '@/utils/tracing';
import {
  APP_ASSET_RULES,
  APP_CACHE_CONTROL,
  APP_EDGE_CACHE,
  APP_EDGE_LIMITER,
  APP_FILES,
  APP_HEALTH,
  APP_SECURITY,
} from './protections';
import type { EdgeLimitEnv, EdgeLimiter } from '@/lib/cloudflare';
import type { ShellApp, ShellParts } from '@/lib/web';

/** What the Worker is given besides the request. */
export type ServeEnv = EdgeLimitEnv & {
  readonly CF_VERSION_METADATA?: { readonly id?: string };
  readonly ASSETS?: { fetch(request: Request): Promise<Response> };
};

/**
 * The static files the Worker serves itself, fetched from the ASSETS binding
 * of the request's environment. Built here, the composition root, so the
 * platform's binding is named nowhere else.
 *
 * @returns the answerer for the app's static files
 */
export function appAssets(): StaticAssets<ServeEnv> {
  return new StaticAssets<ServeEnv>(
    {
      fetcher: async (request, env) => {
        if (!env.ASSETS) {
          throw new Error('the ASSETS binding is missing');
        }
        return new CloudflareAssets(env.ASSETS).fetch(request);
      },
      rules: APP_ASSET_RULES,
    },
    { securityHeaders: SECURITY_HEADERS, defaultResourcePolicy: 'same-site' },
  );
}

/** The app that answers what the edge does not: the generated OpenNext handler. */
export type ServeApp = ShellApp<ExecutionContext>;

/** The pieces `WorkerServer` works with, passed in so a test can supply its own. */
export interface ServeDeps {
  /** The app that answers what the shell does not. */
  readonly app: ServeApp;
  /** The edge cache, or undefined where there is none (plain Node). */
  readonly cache?: Cache;
  /** What is rate limited, and how; the app's own unless a test supplies another. */
  readonly limiter?: EdgeLimiter;
  /** What the edge may keep a copy of; the app's own unless a test supplies another. */
  readonly edgeCache?: ShellParts<ServeEnv>['edgeCache'];
  /** The policy, headers and nonces of every answer; the app's own unless a test supplies another. */
  readonly security?: ShellParts<ServeEnv>['security'];
  /** The cache rules of every answer; the app's own unless a test supplies others. */
  readonly cacheControl?: ShellParts<ServeEnv>['cacheControl'];
  /** The standard files the Worker answers itself; the app's own unless a test supplies others. */
  readonly files?: NonNullable<ShellParts<ServeEnv>['files']>;
  /** The static files the Worker serves itself; the app's own unless a test supplies others. */
  readonly assets?: NonNullable<ShellParts<ServeEnv>['assets']>;
  /** Answers `GET /health`; the app's own unless a test supplies another. */
  readonly health?: NonNullable<ShellParts<ServeEnv>['health']>;
}

/** Answers the Worker's requests with the app's shell, built over the pieces it is given. */
export class WorkerServer {
  readonly #deps: ServeDeps;

  /**
   * Make the server.
   *
   * @param deps - the app, and any piece a test supplies in place of the app's own
   */
  public constructor(deps: ServeDeps) {
    this.#deps = deps;
  }

  /**
   * Answer one request with the app's shell.
   *
   * @param request - the incoming request
   * @param env - the Worker's environment
   * @param ctx - the Worker's execution context
   * @returns the response
   */
  public async handle(
    request: Request,
    env: ServeEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const deps = this.#deps;
    const cache = deps.cache ?? new WorkersCacheProvider().cache();
    const shell = new WebShell<ServeEnv, ExecutionContext>({
      security: deps.security ?? APP_SECURITY,
      edgeCache: deps.edgeCache ?? APP_EDGE_CACHE,
      cacheControl: deps.cacheControl ?? APP_CACHE_CONTROL,
      limiter: deps.limiter ?? APP_EDGE_LIMITER,
      files: deps.files ?? APP_FILES,
      assets: deps.assets ?? appAssets(),
      health: deps.health ?? APP_HEALTH,
      ...(cache ? { cache } : {}),
      onFlow: async (flowId) => errorContext.set({ 'flow.id': flowId }),
    });
    return shell.handle(request, env, ctx, deps.app);
  }
}
