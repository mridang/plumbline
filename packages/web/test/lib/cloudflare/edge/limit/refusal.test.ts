import { describe, expect, it } from '@jest/globals';

import { RefusalResponses } from '@/lib/cloudflare/edge/limit/refusal';

const refusals = new RefusalResponses();

describe('RefusalResponses.tooManyRequests', () => {
  it('answers an MCP client with a JSON-RPC error it can read cross-origin', async () => {
    const response = refusals.tooManyRequests('jsonrpc', 60);
    expect(response.status).toBe(429);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(await response.json()).toMatchObject({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32_603, data: { retryAfterSeconds: 60 } },
    });
  });

  it('answers an OAuth client with an OAuth error', async () => {
    const response = refusals.tooManyRequests('oauth', 60);
    expect(await response.json()).toMatchObject({
      error: 'temporarily_unavailable',
    });
    expect(response.headers.get('pragma')).toBe('no-cache');
  });

  it('answers the API with a problem document', async () => {
    const response = refusals.tooManyRequests('problem', 60);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(await response.json()).toMatchObject({
      type: '/problems/rate-limited',
      status: 429,
    });
  });

  it('answers a page with plain text', async () => {
    const response = refusals.tooManyRequests('text', 60);
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('retry-after')).toBe('60');
  });
});
