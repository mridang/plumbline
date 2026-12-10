/**
 * @packageDocumentation
 *
 * The shell of a web app: everything that every response of the app gets, set
 * up once. A request passes through it in this order:
 *
 *  1. it is given a flow id, the caller's own when sane, so it can be followed
 *     through the logs;
 *  2. a caller over a rate limit is refused at once, before anything is looked
 *     up, so a page that is cached still counts;
 *  3. the standard files (`robots.txt`, `sitemap.xml`, the manifest,
 *     `security.txt` and the site's own text documents), `GET /health` and the
 *     policy's violation reports are answered here, so the app has no route
 *     for them; so are the few static files with a rule of their own (icons,
 *     the service worker), fetched from the platform's asset store with their
 *     headers set here;
 *  4. a kept page may come from the edge copy, with a fresh Content Security
 *     Policy nonce of its own;
 *  5. everything else goes to the app, with the policy and its nonce on the
 *     request (that is where Next.js looks for it) and on the response;
 *  6. whatever goes back carries the security and cache headers, and a
 *     `Server-Timing` header with how long the shell took and where.
 */

import { StaticAssets } from './assets';
import { PageCacheControl } from './cache/control';
import { EdgeCachePolicy } from './cache/policy';
import { SiteFiles } from './files/site';
import { HealthEndpoint } from './health';
import { SECURITY_HEADERS, SecurityHeaders } from './headers/headers';
import { replacingHeaders } from './headers/replace';
import { SecurityMiddleware } from './middleware';
import { RandomNonceSource } from './nonce/random';
import { ContentSecurityPolicy } from './policy/csp';
import { ReportingEndpoints } from './policy/reporting';
import { ReportCollector } from './reports/collector';
import type { HealthOptions } from './health';
import type { SiteFilesOptions } from './files/site';
import type { StaticAssetsOptions } from './assets';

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

/** What happened to a request, for the `Server-Timing` header. */
interface Timing {
  /** What the edge cache did: kept page served, looked and missed, or not consulted. */
  readonly edge: 'hit' | 'miss' | 'skip';
  /** Milliseconds the app took, when it was asked. */
  readonly appMs?: number;
}

/** The answer to a request, and what happened on the way to it. */
interface Answered {
  /** The response. */
  readonly response: Response;
  /** What happened on the way. */
  readonly timing: Timing;
}

/** Longest `X-Flow-ID` accepted from a caller, and the characters it may use. */
const FLOW_ID = /^[A-Za-z0-9._:~-]{1,128}$/u;

/**
 * Milliseconds as `Server-Timing` wants them: a number with at most one decimal.
 *
 * @param value - the milliseconds
 * @returns the number, written out
 */
function ms(value: number): string {
  return String(Math.round(Math.max(value, 0) * 10) / 10);
}

/**
 * The `Server-Timing` value: the total, the edge cache outcome and, if asked, the app.
 *
 * @param totalMs - how long the shell took in all
 * @param timing - what happened on the way
 * @returns the header's value
 */
export function serverTiming(totalMs: number, timing: Timing): string {
  return [
    `total;dur=${ms(totalMs)}`,
    `edge;desc="${timing.edge}"`,
    ...(timing.appMs === undefined ? [] : [`app;dur=${ms(timing.appMs)}`]),
  ].join(', ');
}

/**
 * The response with one more header (responses from the app are read-only).
 *
 * @param response - the response
 * @param name - the header's name
 * @param value - the header's value
 * @returns a copy with the header set
 */
function withHeader(response: Response, name: string, value: string): Response {
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: replacingHeaders(response.headers, { [name]: value }),
  });
}

/**
 * The shell of a web app.
 *
 * @public
 */
export class WebShell<
  Env extends ShellEnv = ShellEnv,
  Ctx extends ShellContext = ShellContext,
> {
  /**
   * Make a shell.
   *
   * @param parts - what the shell is made of
   */
  public constructor(public readonly parts: ShellParts<Env>) {}

  /**
   * Build a shell from plain values: the policy, headers, cache rules, files
   * and limits of a site, with nothing to construct first.
   *
   * @param config - what the site tells its shell
   * @returns the shell
   */
  public static configure<Env extends ShellEnv = ShellEnv>(
    config: WebShellConfig<Env>,
  ): WebShell<Env> {
    const reporting = new ReportingEndpoints(config.reportPath);
    return new WebShell<Env>({
      security: new SecurityMiddleware({
        policy: new ContentSecurityPolicy({ ...config.policy, reporting }),
        headers: new SecurityHeaders({ ...config.headers, reporting }),
        nonces: new RandomNonceSource(),
      }),
      edgeCache: new EdgeCachePolicy(config.edgeCache),
      cacheControl: new PageCacheControl(config.cacheControl),
      files: new SiteFiles(config.files),
      health: new HealthEndpoint(config.health),
      reports: new ReportCollector(config.reportPath),
      ...(config.assets
        ? {
            assets: new StaticAssets(config.assets, {
              securityHeaders: config.headers.headers ?? SECURITY_HEADERS,
              defaultResourcePolicy: 'same-site',
            }),
          }
        : {}),
      ...(config.limiter ? { limiter: config.limiter } : {}),
    });
  }

  /**
   * Answer one request. Every answer carries an `X-Flow-ID`: the caller's own
   * when it sent a sane one, otherwise a fresh one. The app sees the same id on
   * the request.
   *
   * @param request - the incoming request
   * @param env - the Worker's environment
   * @param ctx - the Worker's execution context
   * @param app - the app that answers what the shell does not
   * @returns the response
   */
  public async handle(
    request: Request,
    env: Env,
    ctx: Ctx,
    app: ShellApp<Ctx>,
  ): Promise<Response> {
    const sent = request.headers.get('X-Flow-ID');
    const flowId =
      sent !== null && FLOW_ID.test(sent) ? sent : crypto.randomUUID();
    // An error in this invocation is shown with the flow it belongs to.
    await this.parts.onFlow?.(flowId);
    const tagged = new Request(request, {
      headers: replacingHeaders(request.headers, { 'X-Flow-ID': flowId }),
    });
    const started = performance.now();
    const { response, timing } = await this.answer(tagged, env, ctx, app);
    if (response.status === 101) {
      return response;
    }
    // The Workers clock only moves on I/O, so small values are normal. Any
    // timing the app already sent is kept.
    const own = serverTiming(performance.now() - started, timing);
    const sentTiming = response.headers.get('Server-Timing');
    return withHeader(
      withHeader(response, 'X-Flow-ID', flowId),
      'Server-Timing',
      sentTiming ? `${sentTiming}, ${own}` : own,
    );
  }

  /**
   * Answer one request, after it has been given its flow id.
   *
   * @param request - the incoming request
   * @param env - the Worker's environment
   * @param ctx - the Worker's execution context
   * @param app - the app that answers what the shell does not
   * @returns the response and what happened on the way
   */
  private async answer(
    request: Request,
    env: Env,
    ctx: Ctx,
    app: ShellApp<Ctx>,
  ): Promise<Answered> {
    const {
      security,
      edgeCache,
      cacheControl,
      limiter,
      files,
      health,
      reports,
      assets,
    } = this.parts;
    const { cache } = this.parts;
    const refused = await limiter?.refusal(request, env);
    if (refused) {
      return {
        response: cacheControl.apply(
          request,
          security.decorate(request, refused),
        ),
        timing: { edge: 'skip' },
      };
    }
    const served = await assets?.answer(request, env);
    if (served) {
      return { response: served, timing: { edge: 'skip' } };
    }
    const file =
      files?.answer(request) ??
      (await health?.answer(request, env)) ??
      (await reports?.answer(request));
    if (file) {
      return {
        response: security.decorate(request, file),
        timing: { edge: 'skip' },
      };
    }
    // Each page gets its own Content Security Policy, with a one-time number
    // the app puts on its scripts.
    const context = security.begin(request);
    const key =
      cache !== undefined && edgeCache.isCacheable(request)
        ? edgeCache.keyFor(request, env.CF_VERSION_METADATA?.id ?? 'dev')
        : undefined;
    if (cache && key) {
      const hit = await cache.match(key);
      if (hit) {
        return {
          response: cacheControl.apply(
            request,
            await security.revive(request, context, hit),
          ),
          timing: { edge: 'hit' },
        };
      }
    }
    const appStarted = performance.now();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the app declares the environment it wants; the shell only passes the Worker's through
    const fetched = await app.fetch(context.forwarded, env as never, ctx);
    const appMs = performance.now() - appStarted;
    // The copy kept at the edge carries its policy, which is where the nonce
    // to replace on a later hit is found; the headers are added to each answer.
    const withPolicy = security.withPolicy(context, fetched);
    if (cache && key) {
      const copy = edgeCache.storableCopy(withPolicy);
      if (copy) {
        ctx.waitUntil(cache.put(key, copy));
      }
    }
    return {
      response: cacheControl.apply(
        request,
        security.decorate(request, withPolicy),
      ),
      timing: { edge: cache && key ? 'miss' : 'skip', appMs },
    };
  }
}
