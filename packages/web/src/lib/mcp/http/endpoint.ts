/**
 * @packageDocumentation
 *
 * The HTTP side of an MCP endpoint, in the order a request is refused:
 *
 * 1. The origin is checked first, before anything is read: a 403 for an origin
 *    that is not allowed, with no CORS headers.
 * 2. `OPTIONS` is the CORS preflight: a 204 for an allowed origin.
 * 3. Any method but `POST` is a 405 that names `POST, OPTIONS`, answered before
 *    the token is checked.
 * 4. The bearer token is checked by the injected {@link TokenGuard}: a 401 or 403
 *    challenge comes from the guard itself.
 * 5. The caller is resolved from the token; no caller is a 401.
 * 6. The body is read within its size cap: 413 when too large, 400 when it is
 *    not JSON.
 * 7. The rate limit counts the message: 429 with `Retry-After` when over.
 * 8. The protocol server answers the message.
 *
 * Steps 5 to 8 run inside {@link Pipeline}, the order every library uses. A
 * failure that is not one of those refusals (the guard breaks, the database is
 * unreachable) is logged and answered with a 503 and `Retry-After`. Every reply
 * apart from the origin refusal is marked `no-store` and carries the CORS
 * headers of its origin.
 *
 * ```ts
 * const endpoint = new McpEndpoint({
 *   origins: new OriginPolicy(['claude.ai']),
 *   self: () => 'https://app.example',
 *   guard: verifyBearer,
 *   caller: (token) => usersById(token.subject),
 *   server: (user) => buildServer(user),
 *   logs: { protocol: logErr, guard: logErr },
 * });
 * export const POST = (request: Request) => endpoint.respond(request);
 * ```
 */

import { createMcpHandler } from '@modelcontextprotocol/server';
import { Pipeline } from '@/lib/endpoint';
import { bodies } from '@/utils/body';
import type { McpServer } from '@modelcontextprotocol/server';
import type { OriginPolicy } from './origins';
import type { Refusal, Token, TokenGuard } from './token';

/** The largest request body, in bytes, unless the endpoint says otherwise: 1 MiB. */
export const DEFAULT_MAX_BODY_BYTES = 1_048_576;

/** Replies carry a person's own data and are never meant to be stored by a shared cache. */
const NO_STORE = { 'Cache-Control': 'no-store' };

/** Where the endpoint logs the failures it sees, one event each. */
export interface EndpointLogs {
  /** An error the protocol server raised while answering. */
  readonly protocol: (error: unknown) => void;
  /** A failure of the token check, or of the stages behind it. */
  readonly guard: (error: unknown) => void;
}

/**
 * What an endpoint is built from. Everything specific to an app is injected:
 * the origin of a request, how a token becomes a caller, and how a call is
 * limited.
 *
 * @typeParam Caller - who is calling
 * @public
 */
export interface McpHttpOptions<Caller> {
  /** Which origins may call. */
  readonly origins: OriginPolicy;
  /** The endpoint's own origin for a request. */
  readonly self: (request: Request) => string;
  /** Checks the bearer token and calls the endpoint with it. */
  readonly guard: TokenGuard;
  /** Who a good token belongs to, or undefined when nobody does. */
  readonly caller: (token: Token) => Promise<Caller | undefined>;
  /** The protocol server for a caller; nothing from one request outlives it. */
  readonly server: (caller: Caller) => McpServer;
  /** The rate limit a call counts against, or null when it may go on. */
  readonly limit?: (caller: Caller, body: unknown) => Promise<Refusal | null>;
  /** The most bytes a body may have. */
  readonly maxBodyBytes?: number;
  /** Where failures are logged. */
  readonly logs: EndpointLogs;
}

/**
 * The HTTP side of an MCP endpoint, configured once and then answering requests.
 *
 * @public
 */
export class McpEndpoint<Caller> {
  /**
   *
   */
  readonly #options: McpHttpOptions<Caller>;

  /**
   * Make the endpoint.
   *
   * @param options - the origins, the token check and the rest
   */
  public constructor(options: McpHttpOptions<Caller>) {
    this.#options = options;
  }

  /**
   * Answer one request to the endpoint, in the order described above.
   *
   * @param request - the incoming request
   * @returns the response
   */
  public async respond(request: Request): Promise<Response> {
    const options = this.#options;
    const self = options.self(request);
    const origin = request.headers.get('origin');
    const cors = options.origins.headers(origin, self);
    if (!options.origins.allows(origin, self)) {
      return refusal(403, 'Origin not allowed');
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== 'POST') {
      return refusal(405, 'Method not allowed', {
        ...cors,
        Allow: 'POST, OPTIONS',
      });
    }
    try {
      const answer = await options.guard(request, async (verified, token) =>
        serveVerified(options, verified, token),
      );
      return withHeaders(answer, { ...cors, ...NO_STORE });
    } catch (error) {
      return failure(options, error, cors);
    }
  }
}

/**
 * Steps 5 to 8 for a request whose token is good. Each refusal is a thrown
 * `Response`, which the pipeline sends as it is.
 *
 * @typeParam Caller - who is calling
 * @param options - the endpoint's configuration
 * @param verified - the request, as the guard passed it on
 * @param token - the token the guard checked
 * @returns the protocol server's reply
 */
export async function serveVerified<Caller>(
  options: McpHttpOptions<Caller>,
  verified: Request,
  token: Token,
): Promise<Response> {
  const pipeline = new Pipeline<Caller, unknown, Response>(
    {
      authenticate: async () => {
        const caller = await options.caller(token);
        if (caller === undefined) {
          throw refusal(401, 'Authorization required');
        }
        return caller;
      },
      read: async (request) => {
        const body = await bodies.json(
          request,
          options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
        );
        if (body.kind === 'too-large') {
          throw refusal(413, 'Request body too large.');
        }
        if (body.kind !== 'ok') {
          throw refusal(400, 'Parse error');
        }
        return body.value;
      },
      handle: async ({ input, caller }) => {
        const over = await options.limit?.(caller, input);
        if (over) {
          throw refusal(
            429,
            `Rate limit reached: at most ${over.limit.limit} requests of this kind every ${over.limit.windowSeconds} seconds.`,
            { 'Retry-After': String(over.retryAfterSeconds) },
          );
        }
        return createMcpHandler(() => options.server(caller), {
          onerror: (error) => options.logs.protocol(error),
        }).fetch(verified, {
          authInfo: {
            token: '',
            clientId: token.clientId,
            scopes: [...token.scopes],
            ...(token.expiresAt ? { expiresAt: token.expiresAt } : {}),
          },
          parsedBody: input,
        });
      },
      write: (response) => response,
    },
    (error) => failure(options, error, {}),
  );
  return pipeline.run(verified);
}

/**
 * A failure past the origin check: logged, and answered with a 503.
 *
 * @typeParam Caller - who is calling
 * @param options - the endpoint's configuration, for its logs
 * @param error - what was thrown
 * @param cors - the CORS headers of the reply
 * @returns the 503 response
 */
export function failure<Caller>(
  options: McpHttpOptions<Caller>,
  error: unknown,
  cors: Readonly<Record<string, string>>,
): Response {
  options.logs.guard(error);
  return refusal(503, 'Something went wrong on the server.', {
    ...cors,
    ...NO_STORE,
    'Retry-After': '5',
  });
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
export function refusal(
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
 * The same reply with more headers. Headers given here win over the reply's own.
 *
 * @param response - the reply
 * @param headers - the headers to add
 * @returns the reply with the headers
 */
export function withHeaders(
  response: Response,
  headers: Readonly<Record<string, string>>,
): Response {
  return new Response(response.body, {
    status: response.status,
    headers: Object.fromEntries([
      ...response.headers.entries(),
      ...Object.entries(headers),
    ]),
  });
}
