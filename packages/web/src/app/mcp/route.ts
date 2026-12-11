/**
 * The OAuth-protected MCP endpoint. Assistants connect to this one URL, are
 * sent through the sign-in flow described by the discovery documents, and then
 * call it with `Authorization: Bearer <access token>`. Without a valid token it
 * answers 401 with a `WWW-Authenticate` challenge pointing at those documents.
 *
 *   POST /mcp  — JSON-RPC 2.0 (one message, or a batch for older clients).
 *
 * The routing lives in the shared `McpEndpoint` of `lib/mcp`; the service
 * (`services().mcp`) supplies this app's token check, people, limits and
 * protocol server, and this file only gives each method its handler.
 */

import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';

/**
 * `POST /mcp`: handle a JSON-RPC message (or batch) from an assistant.
 * Answers 200 with the reply, 202 for notifications, 400 for a malformed
 * message, 401 without a valid bearer token, 403 for an origin that is not
 * allowed or a token that lacks the scope the call needs, 413 for a body over
 * 1 MiB, 429 (with `Retry-After`) for a user over their rate limit and 503 (with
 * `Retry-After`) when the token could not be checked.
 *
 * `GET /mcp` and `DELETE /mcp`: a request with no event stream and no session
 * to end, refused with 405 (`Allow: POST, OPTIONS`) once the origin is allowed.
 *
 * `OPTIONS /mcp`: the CORS preflight. Answers 204 with the CORS headers for an
 * allowed origin, or 403 for one that is not.
 */
export async function POST(request: Request): Promise<Response> {
  return services().mcp.respond(request, appOrigins.of(request));
}

/** `GET /mcp`: refused with 405, see {@link POST}. */
export async function GET(request: Request): Promise<Response> {
  return services().mcp.respond(request, appOrigins.of(request));
}

/** `DELETE /mcp`: refused with 405, see {@link POST}. */
export async function DELETE(request: Request): Promise<Response> {
  return services().mcp.respond(request, appOrigins.of(request));
}

/** `OPTIONS /mcp`: the CORS preflight, see {@link POST}. */
export async function OPTIONS(request: Request): Promise<Response> {
  return services().mcp.respond(request, appOrigins.of(request));
}
