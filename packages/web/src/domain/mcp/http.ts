/**
 * @packageDocumentation
 *
 * The HTTP side of the MCP endpoint: check where the request came from, who is
 * calling (the OAuth server's access token), and that they are not over their
 * limit, then hand the message to the SDK's handler.
 *
 * The order matters. The origin is checked before anything is read; the token
 * before the body; the size cap before the JSON is parsed; and the rate limit
 * after the token, so it counts per person.
 */

import { createMcpHandler } from '@modelcontextprotocol/server';
import { requireMcpAuth } from '@better-auth/mcp';

import { eq } from 'drizzle-orm';
import { MCP_RESOURCE } from '@/domain/auth';

import { user } from '@/domain/db/schema';
import { errorMessage, logError } from '@/utils/log';
import { parseUrl } from '@/utils/url';
import { errorContext } from '@/utils/tracing';
import { checkRateLimits, readJsonBody } from './request-limits';
import { ALLOWED_ORIGINS_SETTING } from './env';
import { SCOPE_READ } from './app';
import type { RateLimitDeps } from './request-limits';
import type { Database } from '@/domain/db';
import type { UserRepository, AuthService } from '@/domain/auth';
import type { McpServerFactory } from './server';

/** The browser origins of the assistants that connect to us, besides our own. */
const ALLOWED_HOSTS: readonly string[] = [
  'claude.ai',
  'claude.com',
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'anthropic.com',
];

/** Replies carry a person's own data and are never meant to be stored by a shared cache. */
const NO_STORE = { 'Cache-Control': 'no-store' };

/** Headers for a reply that may be read by a page on an allowed origin. */
const CORS = {
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': [
    'Authorization',
    'Content-Type',
    'Accept',
    'MCP-Protocol-Version',
    'Mcp-Method',
    'Mcp-Name',
    'traceparent',
    'tracestate',
  ].join(', '),
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Retry-After',
  'Access-Control-Max-Age': '600',
};

/** The HTTP side of the MCP endpoint. */
export class McpHttp {
  readonly #db: Database;
  readonly #auth: AuthService;
  readonly #users: UserRepository;
  readonly #servers: McpServerFactory;
  readonly #rate: () => RateLimitDeps;
  readonly #readEnv: (name: string) => string | undefined;

  /**
   * Make the endpoint.
   *
   * @param db - where the sign-in users are stored
   * @param auth - checks the access tokens
   * @param users - the app's people
   * @param servers - builds the MCP server for a caller
   * @param rate - the counters, clock and dice for the rate limit
   * @param readEnv - reads an optional setting
   */
  public constructor(
    db: Database,
    auth: AuthService,
    users: UserRepository,
    servers: McpServerFactory,
    rate: () => RateLimitDeps,
    readEnv: (name: string) => string | undefined,
  ) {
    this.#db = db;
    this.#auth = auth;
    this.#users = users;
    this.#servers = servers;
    this.#rate = rate;
    this.#readEnv = readEnv;
  }

  /**
   * Whether a request's `Origin` may reach the endpoint. A request with none (a
   * server or a desktop app) is fine; one from a web page must come from this
   * site, an assistant's site, a local tool, or an origin the operator added with
   * `MCP_ALLOWED_ORIGINS`.
   *
   * @param origin - the `Origin` header
   * @param selfOrigin - this site's own origin
   * @returns whether it may call
   */
  private originAllowed(origin: string | null, selfOrigin: string): boolean {
    if (origin === null || origin === selfOrigin) {
      return true;
    }
    const extra = (this.#readEnv(ALLOWED_ORIGINS_SETTING) ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '' && entry !== '*' && entry !== 'null');
    if (extra.includes(origin)) {
      return true;
    }
    const url = parseUrl(origin);
    if (url?.origin !== origin) {
      return false;
    }
    const host = url.hostname.toLowerCase();
    return (
      ['localhost', '127.0.0.1', '[::1]'].includes(host) ||
      (url.protocol === 'https:' &&
        ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)))
    );
  }

  /**
   * CORS headers for a reply to `request`: its own allowed origin echoed back, or
   * none at all for a request with no (or a refused) origin.
   *
   * @param request - the request
   * @param selfOrigin - this site's own origin
   * @returns the headers
   */
  private corsFor(
    request: Request,
    selfOrigin: string,
  ): Record<string, string> {
    const origin = request.headers.get('origin');
    return origin !== null && this.originAllowed(origin, selfOrigin)
      ? { ...CORS, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
      : {};
  }

  /**
   * A JSON-RPC style refusal with a status, for what happens before the SDK's
   * handler can speak.
   *
   * @param status - the HTTP status
   * @param message - what went wrong
   * @param headers - extra headers
   * @returns the response
   */
  private refusal(
    status: number,
    message: string,
    headers: Readonly<Record<string, string>> = {},
  ): Response {
    return Response.json(
      { jsonrpc: '2.0', id: null, error: { code: -32_600, message } },
      { status, headers: { ...NO_STORE, ...headers } },
    );
  }

  /**
   * The app's person behind a Better Auth user, or undefined when there is none.
   *
   * @param authUserId - the sign-in user's id (the token's `sub`)
   * @returns the person's record
   */
  private async appUserOf(authUserId: string) {
    const [row] = await this.#db
      .select({ appUserId: user.appUserId })
      .from(user)
      .where(eq(user.id, authUserId))
      .limit(1);
    return typeof row?.appUserId === 'number'
      ? this.#users.getUserById(row.appUserId)
      : undefined;
  }

  /**
   * Answer a request to the MCP endpoint.
   *
   * @param request - the incoming request
   * @param origin - this site's public origin
   * @returns the response
   */
  public async respond(request: Request, origin: string): Promise<Response> {
    const rate = this.#rate();
    const cors = this.corsFor(request, origin);
    if (!this.originAllowed(request.headers.get('origin'), origin)) {
      return this.refusal(403, 'Origin not allowed');
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return this.refusal(405, 'Method not allowed', {
        ...cors,
        Allow: 'POST, OPTIONS',
      });
    }
    try {
      const answer = await requireMcpAuth(
        this.#auth.instance,
        async (verified, claims) => {
          const caller = claims.sub
            ? await this.appUserOf(claims.sub)
            : undefined;
          if (!caller) {
            return this.refusal(401, 'Authorization required');
          }
          await errorContext.set({
            'user.id': caller.id,
            'auth.method': 'mcp',
            'auth.client_id':
              typeof claims['azp'] === 'string' ? claims['azp'] : '',
          });
          const body = await readJsonBody(request);
          if (body.kind === 'too-large') {
            return this.refusal(413, 'Request body too large.');
          }
          if (body.kind !== 'ok') {
            return this.refusal(400, 'Parse error');
          }
          const parsed = body.value;
          const over = await checkRateLimits(caller, parsed, rate);
          if (over) {
            return this.refusal(
              429,
              `Rate limit reached: at most ${over.limit.limit} requests of this kind every ${over.limit.windowSeconds} seconds.`,
              { 'Retry-After': String(over.retryAfterSeconds) },
            );
          }
          return createMcpHandler(() => this.#servers.create(caller), {
            onerror: (error) =>
              logError({ event: 'mcp.error', error: errorMessage(error) }),
          }).fetch(verified, {
            authInfo: {
              token: '',
              clientId: typeof claims['azp'] === 'string' ? claims['azp'] : '',
              scopes:
                typeof claims['scope'] === 'string'
                  ? claims['scope'].split(' ')
                  : [],
              ...(claims.exp ? { expiresAt: claims.exp } : {}),
            },
            parsedBody: parsed,
          });
        },
        { resource: MCP_RESOURCE, challengeScopes: [SCOPE_READ] },
      )(request);
      return new Response(answer.body, {
        status: answer.status,
        headers: Object.fromEntries([
          ...answer.headers.entries(),
          ...Object.entries({ ...cors, ...NO_STORE }),
        ]),
      });
    } catch (error) {
      logError({
        event: 'mcp.bearer_check_failed',
        error: errorMessage(error),
      });
      return this.refusal(503, 'Something went wrong on the server.', {
        ...cors,
        'Retry-After': '5',
      });
    }
  }
}
