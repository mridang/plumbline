/**
 * The OAuth-protected MCP endpoint. Assistants connect to this one URL, are
 * sent through the sign-in flow described by the discovery documents, and then
 * call it with `Authorization: Bearer <access token>`. Without a valid token it
 * answers 401 with a `WWW-Authenticate` challenge pointing at those documents.
 *
 *   POST /mcp  — JSON-RPC 2.0 (one message, or a batch for older clients).
 *
 * The routing lives in `respondToMcp` (`src/lib/mcp/http.ts`), which the
 * conformance harness runs too; this file only supplies the real token check
 * and this site's origin.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Controller } from '@/utils/controller';
import { services } from '@/domain/services';
import type { Method } from '@/utils/controller';

/** One call to the endpoint: the request the JSON-RPC message came in. */
interface Call {
  /** The incoming request. */
  readonly request: Request;
}

/** The MCP endpoint: one URL that every assistant talks to, the JSON-RPC method inside the body picking the operation. */
class McpController extends Controller<Call, null, null, Response> {
  /** Make the endpoint. */
  public constructor() {
    super();
  }

  /**
   * The endpoint answers all four: `POST` carries the messages, `GET` and
   * `DELETE` are refused with a 405 once the caller is checked, and `OPTIONS`
   * is the CORS preflight.
   *
   * @returns the methods
   */
  protected override methods(): readonly Method[] {
    return ['POST', 'GET', 'DELETE', 'OPTIONS'];
  }

  /**
   * There is one operation: the JSON-RPC message.
   *
   * @param _method - the request's method
   * @param request - the incoming request
   * @returns the call
   */
  protected override dispatch(_method: Method, request: Request): Call {
    return { request };
  }

  /**
   * The token is checked inside `McpHttp`, in the order its refusals need.
   *
   * @returns nothing
   */
  protected override guard(): null {
    return null;
  }

  /**
   * The body is read inside `McpHttp`, within its size limits.
   *
   * @returns nothing
   */
  protected override decode(): null {
    return null;
  }

  /**
   * Answer the call over this request's services.
   *
   * @param op - the call
   * @returns the JSON-RPC answer
   */
  protected override async handle(op: Call): Promise<Response> {
    return services().mcp.respond(op.request, appOrigins.of(op.request));
  }

  /**
   * The answer is already a response.
   *
   * @param _op - the call
   * @param output - what `handle` gave
   * @returns the response
   */
  protected override encode(_op: Call, output: Response): Response {
    return output;
  }
}

/** The MCP endpoint of this app. */
const mcp = new McpController();

/**
 * `POST /mcp`: handle a JSON-RPC message (or batch) from an assistant.
 * Answers 200 with the reply (404 for an unknown method in the newest
 * revision), 202 for notifications, 400 for a malformed message or mismatched
 * headers, 401 without a valid bearer token, 403 for an origin that is not
 * allowed or a token that lacks the scope the call needs, 413 for a body over
 * 1 MiB, 429 (with `Retry-After`) for a user over their rate limit and 503 (with
 * `Retry-After`) when the token could not be checked.
 *
 * `GET /mcp` and `DELETE /mcp`: there is no event stream and no session to end,
 * so a valid caller gets 405 (`Allow: POST, OPTIONS`); everyone else gets the
 * same 401 or 403 as `POST`.
 *
 * `OPTIONS /mcp`: the CORS preflight. Answers 204 with the CORS headers for an
 * allowed origin, or 403 for one that is not.
 */
export const { POST, GET, DELETE, OPTIONS } = mcp.handlers();
