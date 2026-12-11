import { describe, expect, it } from '@jest/globals';

import { McpServer } from '@modelcontextprotocol/server';
import { McpEndpoint } from '@/lib/mcp/http/endpoint';
import { OriginPolicy } from '@/lib/mcp/http/origins';
import { recorder } from '../../../helpers/recorder';
import type { McpHttpOptions } from '@/lib/mcp/http/options';
import type { Token } from '@/lib/mcp/http/token';

const SELF = 'https://app.example';
const TOKEN: Token = {
  subject: 'sub-1',
  clientId: 'client-1',
  scopes: ['checks:read'],
};
const NOTHING = (): undefined => undefined;
const NONE = async (): Promise<undefined> => undefined;

/**
 * The options of an endpoint whose token is always good and whose person is
 * always the same. Every part can be swapped in a test.
 *
 * @param overrides - the parts to replace
 * @returns the options
 */
function options(
  overrides: Partial<McpHttpOptions<{ readonly id: number }>> = {},
): McpHttpOptions<{ readonly id: number }> {
  return {
    origins: new OriginPolicy(['claude.ai']),
    self: () => SELF,
    guard: async (request, next) => next(request, TOKEN),
    caller: async () => ({ id: 7 }),
    server: () => new McpServer({ name: 'test', version: '1.0.0' }),
    logs: { protocol: NOTHING, guard: NOTHING },
    ...overrides,
  };
}

/**
 * A request to the endpoint with a method, origin and body.
 *
 * @param method - the HTTP method
 * @param init - the origin, body and headers
 * @returns the request
 */
function call(
  method: string,
  init: {
    origin?: string;
    body?: string;
    headers?: Record<string, string>;
  } = {},
): Request {
  return new Request(`${SELF}/mcp`, {
    method,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(init.origin ? { origin: init.origin } : {}),
      ...init.headers,
    },
    ...(init.body === undefined ? {} : { body: init.body }),
  });
}

const LIST = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });

describe('McpEndpoint.respond', () => {
  it('refuses an origin that is not allowed with 403 before the guard runs', async () => {
    const guard = recorder(
      async (
        request: Request,
        next: (r: Request, t: Token) => Promise<Response>,
      ) => next(request, TOKEN),
    );
    const res = await new McpEndpoint(options({ guard })).respond(
      call('POST', { origin: 'https://evil.example', body: LIST }),
    );
    expect(res.status).toBe(403);
    expect(guard.calls).toHaveLength(0);
  });

  it('answers the preflight of an allowed origin with 204 and its CORS headers', async () => {
    const res = await new McpEndpoint(options()).respond(
      call('OPTIONS', { origin: 'https://claude.ai' }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://claude.ai',
    );
  });

  it('refuses GET with 405 before the guard runs, naming the allowed methods', async () => {
    const guard = recorder(
      async (
        request: Request,
        next: (r: Request, t: Token) => Promise<Response>,
      ) => next(request, TOKEN),
    );
    const res = await new McpEndpoint(options({ guard })).respond(call('GET'));
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST, OPTIONS');
    expect(guard.calls).toHaveLength(0);
  });

  it('passes a refusal of the guard through unchanged, with no-store', async () => {
    const res = await new McpEndpoint(
      options({
        guard: async () =>
          new Response('denied', {
            status: 401,
            headers: { 'WWW-Authenticate': 'Bearer' },
          }),
      }),
    ).respond(call('POST', { body: LIST }));
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toBe('Bearer');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('answers 401 with an invalid_token challenge when the token belongs to nobody', async () => {
    const res = await new McpEndpoint(options({ caller: NONE })).respond(
      call('POST', { body: LIST }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      'error="invalid_token"',
    );
  });

  it('answers 413 for a body over the cap, and never runs the limit', async () => {
    const limit = recorder(async () => null);
    const res = await new McpEndpoint(
      options({ limit, maxBodyBytes: 8 }),
    ).respond(call('POST', { body: LIST }));
    expect(res.status).toBe(413);
    expect(limit.calls).toHaveLength(0);
  });

  it('answers 400 for a body that is not JSON', async () => {
    const res = await new McpEndpoint(options()).respond(
      call('POST', { body: '{nope' }),
    );
    expect(res.status).toBe(400);
  });

  it('answers 429 with Retry-After when the caller is over the limit', async () => {
    const res = await new McpEndpoint(
      options({
        limit: async () => ({
          limit: { limit: 2, windowSeconds: 60 },
          retryAfterSeconds: 13,
        }),
      }),
    ).respond(call('POST', { body: LIST }));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('13');
  });

  it('answers the protocol message with 200 once every step has passed', async () => {
    const res = await new McpEndpoint(options()).respond(
      call('POST', { body: LIST }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('answers 503 and logs when the guard fails, rather than a 500', async () => {
    const logged = recorder((_error: unknown) => undefined);
    const res = await new McpEndpoint(
      options({
        guard: async () => {
          throw new Error('jwks unreachable');
        },
        logs: { protocol: NOTHING, guard: logged },
      }),
    ).respond(call('POST', { body: LIST }));
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('5');
    expect(logged.calls).toHaveLength(1);
  });

  it('answers 503 when the caller lookup fails', async () => {
    const res = await new McpEndpoint(
      options({
        caller: async () => {
          throw new Error('database down');
        },
      }),
    ).respond(call('POST', { body: LIST }));
    expect(res.status).toBe(503);
  });
});
