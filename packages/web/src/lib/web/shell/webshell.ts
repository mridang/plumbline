import { StaticAssets } from '../assets';
import { PageCacheControl } from '../cache/control';
import { EdgeCachePolicy } from '../cache/policy';
import { ServeAssets } from '../features/assets';
import { RefuseOverLimit } from '../features/refuse';
import { ServePage } from '../features/page';
import { ServeStandard } from '../features/standard';
import { SiteFiles } from '../files/site';
import { HealthEndpoint } from '../health';
import { SECURITY_HEADERS } from '../headers/defaults';
import { SecurityHeaders } from '../headers/headers';
import { replacingHeaders } from '../headers/replace';
import { SecurityMiddleware } from '../middleware';
import { RandomNonceSource } from '../nonce';
import { ContentSecurityPolicy } from '../policy/csp';
import { ReportingEndpoints } from '../policy/reporting';
import { ReportCollector } from '../reports';
import { Site } from '../site';
import { serverTiming } from './timing';
import { withHeader } from './response';
import type { Answer } from '../site';
import type {
  ShellApp,
  ShellContext,
  ShellEnv,
  ShellParts,
  WebShellConfig,
} from './parts';

/** Longest `X-Flow-ID` accepted from a caller, and the characters it may use. */
const FLOW_ID = /^[A-Za-z0-9._:~-]{1,128}$/u;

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
    const { response, timing }: Answer = await this.site().answer(
      tagged,
      env,
      ctx,
      app,
    );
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
   * The site this shell is: its features, in the order a request meets them.
   * A refusal comes first, then the static files, then the standard files and
   * the page, which always answers.
   *
   * @returns the site
   */
  public site(): Site<Env, Ctx> {
    const {
      security,
      edgeCache,
      cacheControl,
      limiter,
      files,
      health,
      reports,
      assets,
      cache,
    } = this.parts;
    const chain = new Site<Env, Ctx>();
    const limited = limiter
      ? chain.use(
          new RefuseOverLimit<Env, Ctx>(limiter, security, cacheControl),
        )
      : chain;
    const served = assets
      ? limited.use(new ServeAssets<Env, Ctx>(assets))
      : limited;
    return served
      .use(new ServeStandard<Env, Ctx>({ files, health, reports, security }))
      .use(
        new ServePage<Env, Ctx>({ security, edgeCache, cacheControl, cache }),
      );
  }
}
