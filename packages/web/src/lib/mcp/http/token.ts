/**
 * @packageDocumentation
 *
 * What an MCP endpoint needs from the access token of a call. The token check
 * itself is injected as a {@link TokenGuard}: it is given the request and a
 * function to run once the token is good, and it answers either with that
 * function's reply or with its own refusal (a 401 challenge, a 403 for a missing
 * scope). The shape matches the callback style of the sign-in library's
 * `requireMcpAuth`, so an OAuth server plugs in without this library knowing it.
 */

/** The facts of a good access token that the endpoint uses. */
export interface Token {
  /** Who the token was issued to: the sign-in user's id. */
  readonly subject: string;
  /** The client (the assistant) the token was issued to. */
  readonly clientId: string;
  /** The scopes the token grants. */
  readonly scopes: readonly string[];
  /** When the token expires, in seconds since the epoch, if it says. */
  readonly expiresAt?: number;
}

/**
 * Checks the bearer token of a request. Calls `next` with the request to serve
 * and the token when the token is good, and returns what `next` returns;
 * otherwise returns the refusal it made.
 */
export type TokenGuard = (
  request: Request,
  next: (verified: Request, token: Token) => Promise<Response>,
) => Promise<Response>;

/** A rate limit a call is over: its budget and how long until it frees up. */
export interface Refusal {
  /** The budget that is spent. */
  readonly limit: {
    /** The most requests allowed in the window. */
    readonly limit: number;
    /** The window's length, in seconds. */
    readonly windowSeconds: number;
  };
  /** How many seconds until the caller may try again. */
  readonly retryAfterSeconds: number;
}
