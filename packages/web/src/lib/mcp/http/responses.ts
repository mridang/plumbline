/**
 * Replies that are not the SDK's own: the refusals that come before the handler can speak, and the 503 for a failure past the origin check. Every one carries `no-store`.
 */

/** Replies carry a person's own data and are never meant to be stored by a shared cache. */
export const NO_STORE = { 'Cache-Control': 'no-store' };

/** Where the endpoint logs the failures it sees, one event each. */
export interface EndpointLogs {
  /** An error the protocol server raised while answering. */
  readonly protocol: (error: unknown) => void;
  /** A failure of the token check, or of the stages behind it. */
  readonly guard: (error: unknown) => void;
}

/**
 * A failure past the origin check: logged, and answered with a 503.
 *
 * @param logs - the endpoint's logs
 * @param error - what was thrown
 * @param cors - the CORS headers of the reply
 * @returns the 503 response
 */
export function failure(
  logs: EndpointLogs,
  error: unknown,
  cors: Readonly<Record<string, string>>,
): Response {
  logs.guard(error);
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
