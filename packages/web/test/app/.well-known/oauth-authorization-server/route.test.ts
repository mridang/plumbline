import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import {
  GET,
  OPTIONS,
} from '@/app/.well-known/oauth-authorization-server/route';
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

describe('GET /.well-known/oauth-authorization-server', () => {
  it('describes the OAuth server at the site root, including dynamic registration', async () => {
    const res = await GET(
      new Request(
        'https://plumbline.apps.mrida.ng/.well-known/oauth-authorization-server',
      ),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      issuer: 'https://plumbline.apps.mrida.ng/api/auth',
      registration_endpoint:
        'https://plumbline.apps.mrida.ng/api/auth/oauth2/register',
    });
  });
});

describe('OPTIONS /.well-known/oauth-authorization-server', () => {
  it('answers the CORS preflight with 204', () => {
    expect(OPTIONS().status).toBe(204);
  });
});
