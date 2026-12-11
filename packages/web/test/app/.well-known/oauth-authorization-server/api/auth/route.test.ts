import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import {
  GET,
  OPTIONS,
} from '@/app/.well-known/oauth-authorization-server/api/auth/route';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV } from '../../../../../helpers/session';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});
afterEach(() => restore());

describe('GET /.well-known/oauth-authorization-server/api/auth', () => {
  it('describes the OAuth server, publicly', async () => {
    const res = await GET(
      new Request(
        'https://plumbline.apps.mrida.ng/.well-known/oauth-authorization-server/api/auth',
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(await res.json()).toMatchObject({
      issuer: 'https://plumbline.apps.mrida.ng/api/auth',
      authorization_endpoint:
        'https://plumbline.apps.mrida.ng/api/auth/oauth2/authorize',
      token_endpoint: 'https://plumbline.apps.mrida.ng/api/auth/oauth2/token',
      registration_endpoint:
        'https://plumbline.apps.mrida.ng/api/auth/oauth2/register',
      code_challenge_methods_supported: ['S256'],
      client_id_metadata_document_supported: true,
    });
  });
});

describe('OPTIONS /.well-known/oauth-authorization-server/api/auth', () => {
  it('answers the CORS preflight with 204', () => {
    expect(OPTIONS().status).toBe(204);
  });
});
