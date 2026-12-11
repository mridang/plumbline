/**
 * @packageDocumentation
 *
 * Which browser origins may call an MCP endpoint, and the CORS headers that let
 * an allowed one read the reply. A request with no `Origin` (a server, a
 * desktop app, a command line tool) is always allowed. A request from a web
 * page must come from the endpoint's own origin, from one of the configured
 * hosts (or one of their subdomains, over HTTPS), from a loopback address, or
 * from an origin listed by the app at request time (`extra`).
 *
 * The hosts and the extra list are injected, so nothing here names an app.
 *
 * ```ts
 * const origins = new OriginPolicy(['claude.ai'], () => ['chrome-extension://abc']);
 * origins.allows('https://claude.ai', 'https://app.example'); // true
 * origins.headers('https://claude.ai', 'https://app.example'); // CORS headers
 * ```
 */

import { parseUrl } from '@/utils/url';

/** Hosts a browser may reach a loopback server from. */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The headers that let an allowed origin send and read the MCP requests and replies. */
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

/** Decides which origins may call, and which CORS headers their replies carry. */
export class OriginPolicy {
  /** The assistants' hosts, each allowed with its subdomains over HTTPS. */
  readonly #hosts: readonly string[];
  /** Origins added at request time. */
  readonly #extra: () => readonly string[];

  /**
   * Make a policy.
   *
   * @param hosts - the assistants' hosts, allowed over HTTPS with their subdomains
   * @param extra - origins added at request time, matched exactly
   */
  public constructor(
    hosts: readonly string[],
    extra: () => readonly string[] = () => [],
  ) {
    this.#hosts = hosts;
    this.#extra = extra;
  }

  /**
   * Whether a request's origin may reach the endpoint.
   *
   * @param origin - the `Origin` header, or null when there is none
   * @param self - the endpoint's own origin
   * @returns whether the request may go on
   */
  public allows(origin: string | null, self: string): boolean {
    if (origin === null || origin === self || this.#extra().includes(origin)) {
      return true;
    }
    const url = parseUrl(origin);
    if (url?.origin !== origin) {
      return false;
    }
    const host = url.hostname.toLowerCase();
    return (
      LOOPBACK.has(host) ||
      (url.protocol === 'https:' &&
        this.#hosts.some(
          (allowed) => host === allowed || host.endsWith(`.${allowed}`),
        ))
    );
  }

  /**
   * The CORS headers for a reply to a request from `origin`: its own origin
   * echoed back when it is allowed, and nothing at all otherwise.
   *
   * @param origin - the `Origin` header, or null when there is none
   * @param self - the endpoint's own origin
   * @returns the headers to add to the reply
   */
  public headers(origin: string | null, self: string): Record<string, string> {
    return origin !== null && this.allows(origin, self)
      ? { ...CORS, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
      : {};
  }
}
