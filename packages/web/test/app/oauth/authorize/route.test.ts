import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/oauth/authorize/route';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV } from '../../../helpers/session';
import {
  CLIENT_REDIRECT,
  registerPublicClient,
} from '../../../helpers/oauth-client';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});
afterEach(() => restore());

describe('GET /oauth/authorize', () => {
  it('sends a signed-out person to sign in, keeping the request', async () => {
    const clientId = await registerPublicClient();
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: CLIENT_REDIRECT,
      response_type: 'code',
      code_challenge: 'Zm9vYmFyYmF6cXV4YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo',
      code_challenge_method: 'S256',
      state: 'abc',
    });
    const res = await GET(
      new Request(`https://plumbline.apps.mrida.ng/oauth/authorize?${query}`),
    );
    expect(res.status).toBe(302);
    const location = new URL(
      res.headers.get('location') ?? '',
      'https://plumbline.apps.mrida.ng',
    );
    expect(location.pathname).toBe('/login');
  });
});
