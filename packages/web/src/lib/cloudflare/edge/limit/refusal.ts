/**
 * @packageDocumentation
 *
 * The 429 a caller over a limit is sent, worded for its kind of client.
 */

import type { RefusalStyle } from './classes';

/** The plain sentence every refusal carries. */
const TOO_MANY = 'Too many requests. Wait a moment and try again.';

/**
 * Writes the answer to a caller over a limit.
 *
 * @public
 */
export class RefusalResponses {
  /**
   * The 429 for a caller over a class's limit, worded for its kind of client:
   * a JSON-RPC error for MCP, an OAuth error for the token and registration
   * endpoints, a problem document for the API, plain text for pages. Always
   * with `Retry-After`, and open CORS for the machine-readable ones (their
   * callers are not browsers on our own pages, and a browser client must be
   * able to read the refusal to back off).
   *
   * @param style - how the client reads refusals
   * @param retryAfterSeconds - how long the caller should wait
   * @returns the 429 response
   */
  public tooManyRequests(
    style: RefusalStyle,
    retryAfterSeconds: number,
  ): Response {
    const common = {
      'Retry-After': String(retryAfterSeconds),
      'Cache-Control': 'no-store',
    };
    const open = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Retry-After',
    };
    switch (style) {
      case 'jsonrpc': {
        return Response.json(
          {
            jsonrpc: '2.0',
            id: null,
            error: {
              code: -32_603,
              message: TOO_MANY,
              data: { retryAfterSeconds },
            },
          },
          { status: 429, headers: { ...common, ...open } },
        );
      }
      case 'oauth': {
        return Response.json(
          { error: 'temporarily_unavailable', error_description: TOO_MANY },
          { status: 429, headers: { ...common, ...open, Pragma: 'no-cache' } },
        );
      }
      case 'problem': {
        return Response.json(
          {
            type: '/problems/rate-limited',
            title: 'Too many requests',
            status: 429,
            detail: TOO_MANY,
          },
          {
            status: 429,
            headers: { ...common, 'Content-Type': 'application/problem+json' },
          },
        );
      }
      case 'text': {
        return new Response(`${TOO_MANY}\n`, {
          status: 429,
          headers: { ...common, 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
      default: {
        return style satisfies never;
      }
    }
  }
}
