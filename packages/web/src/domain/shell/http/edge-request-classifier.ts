/**
 * @packageDocumentation
 *
 * Sorts a request into the rate-limit classes this app adds to the ones every
 * app has (see `extras.ts` for what each class counts).
 */

/** Sorts a path into the classes every app has, by this app's own paths. */
export type OwnClass =
  'auth' | 'token' | 'register' | 'mcp' | 'mcpAnonymous' | 'scan';

/** A scan's run on the scanner container: `/api/scans/{id}/run`. It costs as much as starting a scan, so it is counted with scans. */
const RUN = /^\/api\/scans\/[^/]+\/run$/u;

/** Says which of this app's own rate-limit classes a request belongs to. */
export class EdgeRequestClassifier {
  /**
   * The class of a request this app counts specially, or undefined when it is
   * one of the classes every app has. A request with no `Authorization` header
   * sent to the MCP endpoint is only probing, so it is counted in a much
   * tighter class than a real client.
   *
   * @param request - the request
   * @returns its class, if it is one of this app's own
   */
  public classify(request: Request): OwnClass | undefined {
    const { pathname } = new URL(request.url);
    if (pathname === '/mcp') {
      return request.headers.has('authorization') ? 'mcp' : 'mcpAnonymous';
    }
    if (pathname === '/api/auth/oauth2/token') {
      return 'token';
    }
    if (pathname === '/api/auth/oauth2/register') {
      return 'register';
    }
    if (
      pathname.startsWith('/oauth/') ||
      pathname.startsWith('/auth/') ||
      pathname.startsWith('/api/auth/') ||
      pathname === '/api/sessions/self'
    ) {
      return 'auth';
    }
    if (request.method !== 'POST') {
      return undefined;
    }
    if (pathname === '/api/scans' || RUN.test(pathname)) {
      return 'scan';
    }
    return undefined;
  }
}
