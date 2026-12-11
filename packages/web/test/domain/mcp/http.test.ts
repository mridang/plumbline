import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';

import { MCP_RESOURCE } from '@/domain/mcp';

import { AUTH_ENV, signedInCookie } from '../../helpers/session';
import { installCloudflareContext, sqliteD1 } from '../../helpers/db/sqlite-d1';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import type { McpService } from '@/domain/mcp';

/** The endpoint over the services of the current request. */
function http(): McpService {
  return services().mcp;
}

const ORIGIN = 'https://plumbline.apps.mrida.ng';

let restore: () => void;
/** An access token the OAuth server would have issued to an app for person 1. */
let token: string;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  made.raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (1, 'a@b.com', 'now', 'now')",
    )
    .run();
  await signedInCookie({ id: 1, email: 'a@b.com' });
  const row = made.raw.prepare('SELECT id FROM user').get();
  const signed = await services().identity.instance.api.signJWT({
    body: {
      payload: {
        sub: String(row?.['id']),
        aud: MCP_RESOURCE,
        azp: 'c1',
        scope: 'checks:read',
        iss: `${ORIGIN}/api/auth`,
        exp: Math.floor(Date.now() / 1000) + 600,
      },
    },
  });
  token = signed.token;
});
afterEach(() => restore());

/** A call to the endpoint with the given method, headers and body. */
const call = async (
  method: string,
  headers: Record<string, string> = {},
  body?: unknown,
) =>
  http().respond(
    new Request(`${ORIGIN}/mcp`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    ORIGIN,
  );

describe('the MCP endpoint', () => {
  it('turns a request without a token away with a challenge that names the metadata', async () => {
    const res = await call(
      'POST',
      {},
      { jsonrpc: '2.0', id: 1, method: 'ping' },
    );
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('turns a request from an origin it does not know away before anything else', async () => {
    const res = await call('POST', { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
  });

  it('answers the preflight of an allowed origin with the origin echoed', async () => {
    const res = await call('OPTIONS', { origin: 'https://claude.ai' });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://claude.ai',
    );
  });

  it('answers GET with 405 naming the methods it takes', async () => {
    const res = await call('GET');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST, OPTIONS');
  });

  it('turns a token that is not ours away', async () => {
    const res = await call('POST', { authorization: 'Bearer nonsense' });
    expect(res.status).toBe(401);
  });

  it('answers a call from a person holding a valid token', async () => {
    const res = await call(
      'POST',
      {
        authorization: `Bearer ${token}`,
        accept: 'application/json, text/event-stream',
      },
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(await res.text()).toContain('list_domains');
  });

  it('refuses a write tool to a token that holds only the read scope', async () => {
    const res = await call(
      'POST',
      {
        authorization: `Bearer ${token}`,
        accept: 'application/json, text/event-stream',
      },
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'remove_domain', arguments: { domain: 'a.com' } },
      },
    );
    expect(res.status).toBe(403);
  });

  it('refuses a body that is not JSON', async () => {
    const res = await http().respond(
      new Request(`${ORIGIN}/mcp`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: '{nope',
      }),
      ORIGIN,
    );
    expect(res.status).toBe(400);
  });
});
