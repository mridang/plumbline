import type { ContentSecurityPolicy } from '../policy/csp';
import type { SecurityHeaders } from '../headers/headers';
import type { EdgeCachePolicy } from '../cache/policy';
import type { PageCacheControl } from '../cache/control';
import type { SecurityMiddleware } from '../middleware';
import type { SiteFiles } from '../files/site';
import type { SiteFilesOptions } from '../files/options';
import type { HealthEndpoint, HealthOptions } from '../health';
import type { StaticAssets, StaticAssetsOptions } from '../assets';
import type { ReportCollector } from '../reports';

/** What the shell reads from the Worker's environment. */
export interface ShellEnv {
  /** Which version of the Worker is running. */
  readonly CF_VERSION_METADATA?: {
    /** The id of the running version. */
    readonly id?: string;
  };
}

/** What the shell needs from the platform's invocation context: a way to let work outlive the response. */
export interface ShellContext {
  /**
   * Keep the invocation alive until the work settles.
   *
   * @param work - the work to wait for
   */
  waitUntil(work: Promise<unknown>): void;
}

/** The app the shell forwards to what it does not answer itself. */
export interface ShellApp<Ctx extends ShellContext = ShellContext> {
  /**
   * Answer a request.
   *
   * @param request - the request, with the policy and its nonce on it
   * @param env - the Worker's environment
   * @param ctx - the Worker's execution context
   * @returns the app's response
   */
  fetch(request: Request, env: never, ctx: Ctx): Response | Promise<Response>;
}

/** What a limiter answers: the refusal, or nothing when the request may go on. */
type Refusal = Response | null | undefined;

/** Refuses the callers that are over a limit. */
export interface RequestLimiter<Env> {
  /**
   * The refusal for a request, if it is over a limit.
   *
   * @param request - the incoming request
   * @param env - the Worker's environment
   * @returns the refusal, or nothing when the request may go on
   */
  refusal(request: Request, env: Env): Promise<Refusal> | Refusal;
}

/** The pieces a shell is made of, passed in so a test can supply its own. */
export interface ShellParts<Env> {
  /** The policy, headers and nonces of every response. */
  readonly security: SecurityMiddleware;
  /** What the edge may keep a copy of, and under what key. */
  readonly edgeCache: EdgeCachePolicy;
  /** The cache rules of every response. */
  readonly cacheControl: PageCacheControl;
  /** Which requests are over their limit; none are refused without one. */
  readonly limiter?: RequestLimiter<Env>;
  /** The standard files the shell answers itself. */
  readonly files?: SiteFiles;
  /** Answers `GET /health`. */
  readonly health?: HealthEndpoint<Env>;
  /** The static files the shell serves from the platform's asset store. */
  readonly assets?: StaticAssets<Env>;
  /** Takes in the reports browsers send about what the policy blocked. */
  readonly reports?: ReportCollector;
  /** The edge cache, or undefined where there is none. */
  readonly cache?: Cache;
  /** Told the flow id of each request, so what goes wrong in the invocation can be tied to it. */
  readonly onFlow?: (flowId: string) => Promise<void> | void;
}

/** What a site tells its shell, in plain values. */
export interface WebShellConfig<Env> {
  /** Where browsers send reports about what the policy blocked. */
  readonly reportPath: string;
  /** The Content Security Policy of the pages. */
  readonly policy: Omit<
    ConstructorParameters<typeof ContentSecurityPolicy>[0],
    'reporting'
  >;
  /** The security headers: which files are open, which pages are public, which need an opener. */
  readonly headers: Omit<
    ConstructorParameters<typeof SecurityHeaders>[0],
    'reporting'
  >;
  /** What the edge keeps a copy of, and under what key. */
  readonly edgeCache: ConstructorParameters<typeof EdgeCachePolicy>[0];
  /** The cache rules of the pages. */
  readonly cacheControl: ConstructorParameters<typeof PageCacheControl>[0];
  /** The standard files the shell answers itself. */
  readonly files: SiteFilesOptions;
  /** What `GET /health` checks: the platform's database probe and the app's own check. */
  readonly health: HealthOptions<Env>;
  /** The static files served through the shell, so it sets their headers: the store to fetch them from, and the rules. */
  readonly assets?: StaticAssetsOptions<Env>;
  /** Which requests are over their limit; none are refused without one. */
  readonly limiter?: RequestLimiter<Env>;
}
