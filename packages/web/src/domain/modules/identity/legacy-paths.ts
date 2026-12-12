/**
 * @packageDocumentation
 *
 * The OAuth paths this app served before Better Auth owned the OAuth server.
 * Connected assistants still hold them, so each one hands its request to Better
 * Auth under `/api/auth`, with the same method, headers and body. Nothing here
 * decides anything: Better Auth answers.
 */

/** Where Better Auth serves its endpoints. */
const AUTH_BASE_PATH = '/api/auth';

/** What a browser or an assistant may send to the OAuth paths cross-origin. */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
} satisfies Readonly<Record<string, string>>;

/** Serves the old OAuth paths from the new ones. */
export class LegacyPaths {
  /**
   * The same request, addressed to the same path under Better Auth's base path.
   * The method, headers and body are kept; the query string is kept too.
   *
   * @param request - the request as it arrived
   * @param path - the path to send it to, relative to `/api/auth`, such as `/oauth2/token`
   * @returns the request to hand to Better Auth
   */
  public retarget(request: Request, path: string): Request {
    const url = new URL(request.url);
    const target = new URL(`${AUTH_BASE_PATH}${path}${url.search}`, url.origin);
    return new Request(target, request);
  }

  /**
   * The answer to a CORS preflight on a legacy path.
   *
   * @returns 204 with the CORS headers
   */
  public legacyPreflight(): Response {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
}
