import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { OPTIONS, POST } from '@/app/oauth/register/route';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV } from '../../../helpers/session';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});
afterEach(() => restore());

describe('POST /oauth/register', () => {
  it('registers a public client without a session, as assistants expect', async () => {
    const res = await POST(
      new Request('https://plumbline.apps.mrida.ng/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'An assistant',
          redirect_uris: ['https://assistant.example.com/callback'],
          token_endpoint_auth_method: 'none',
        }),
      }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      client_id: expect.any(String),
      client_name: 'An assistant',
    });
  });

  it.each([
    ['a loopback http callback', 'http://localhost:9/cb'],
    ['a loopback IPv4 callback', 'http://127.0.0.1:9/cb'],
    ['a loopback http callback on another port', 'http://localhost:9999/cb'],
    ['a reverse-domain app-scheme callback', 'com.example.app:/cb'],
  ])(
    'registers a native client without application_type for %s',
    async (_label, redirectUri) => {
      const res = await POST(
        new Request('https://plumbline.apps.mrida.ng/oauth/register', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            redirect_uris: [redirectUri],
            token_endpoint_auth_method: 'none',
          }),
        }),
      );
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({
        application_type: 'native',
        redirect_uris: [redirectUri],
      });
    },
  );

  it('still refuses a plain http callback on a remote host without application_type', async () => {
    const res = await POST(
      new Request('https://plumbline.apps.mrida.ng/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          redirect_uris: ['http://example.com/cb'],
          token_endpoint_auth_method: 'none',
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: 'invalid_redirect_uri',
    });
  });
});

describe('OPTIONS /oauth/register', () => {
  it('answers the CORS preflight with 204', () => {
    const res = OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });
});
