import type { OriginPolicy } from './origins';
import type { EndpointLogs } from './responses';
import type { Refusal, Token, TokenGuard } from './token';
import type { McpServer } from '@modelcontextprotocol/server';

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

/** The largest request body, in bytes, unless the endpoint says otherwise: 1 MiB. */
export const DEFAULT_MAX_BODY_BYTES = 1_048_576;
