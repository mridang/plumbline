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

import { Pipeline } from '@/lib/endpoint';
import { NO_STORE, failure, refusal, withHeaders } from './responses';
import { serveVerified } from './serve';
import type { TokenGuard } from './token';
import type { McpHttpOptions } from './options';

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
      return failure(options.logs, error, cors);
    }
  }
}
