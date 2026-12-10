/**
 * @packageDocumentation
 *
 * `GET /health`, answered by the shell so no app has a route for it: whether
 * the Worker is up, whether the database binding can be reached, and whatever
 * else the app checks about itself. The platform is injected, so nothing here
 * knows where the database lives.
 */

/** The outcome of an app's own check. */
export interface HealthOutcome {
  /** Whether the app is healthy; false turns the answer into a 503. */
  readonly ok: boolean;
  /** Extra fields for the body of the answer. */
  readonly details: Readonly<Record<string, unknown>>;
}

/** What the health endpoint is told about the app and its platform. */
export interface HealthOptions<Env> {
  /**
   * Whether the database binding can be reached. A missing binding is
   * reported in the body (`db: false`) and does not fail the check.
   *
   * @param env - the Worker's environment
   * @returns `true` when the database can be reached
   */
  readonly database: (env: Env) => boolean;
  /** What the app checks about itself; nothing beyond the Worker answering when absent. */
  readonly check?: () => Promise<HealthOutcome>;
}

/** Where the health check is answered. */
export const HEALTH_PATH = '/health';

/**
 * Answers `GET /health` with 200, or 503 when the app says it is not healthy.
 * Needs no sign-in, and is never cached: the answer must reflect right now.
 *
 * @public
 */
export class HealthEndpoint<Env> {
  /**
   * Make the endpoint.
   *
   * @param options - the platform's probe and the app's own check
   */
  public constructor(private readonly options: HealthOptions<Env>) {}

  /**
   * The answer to a request for the health check.
   *
   * @param request - the incoming request
   * @param env - the Worker's environment
   * @returns the answer, or `undefined` when the request is for something else
   */
  public async answer(
    request: Request,
    env: Env,
  ): Promise<Response | undefined> {
    if (
      new URL(request.url).pathname !== HEALTH_PATH ||
      (request.method !== 'GET' && request.method !== 'HEAD')
    ) {
      return undefined;
    }
    const app = (await this.options.check?.()) ?? { ok: true, details: {} };
    const body = {
      ok: app.ok,
      db: this.options.database(env),
      ts: new Date().toISOString(),
      ...app.details,
    };
    return new Response(
      request.method === 'HEAD' ? null : JSON.stringify(body),
      {
        status: app.ok ? 200 : 503,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      },
    );
  }
}
