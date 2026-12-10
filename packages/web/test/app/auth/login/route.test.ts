import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/auth/login/route';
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

const start = async (query = '') =>
  GET(new Request(`https://plumbline.apps.mrida.ng/auth/login${query}`));

describe('GET /auth/login', () => {
  it('sends the browser to Google asking only who the person is', async () => {
    const res = await start();
    const target = new URL(res.headers.get('location') ?? '');
    expect(res.status).toBe(307);
    expect(`${target.origin}${target.pathname}`).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(target.searchParams.get('client_id')).toBe('client-id');
    expect(target.searchParams.get('redirect_uri')).toBe(
      'https://plumbline.apps.mrida.ng/api/auth/callback/google',
    );
    expect(target.searchParams.get('scope')).toContain('email');
  });

  it('remembers the round trip in cookies', async () => {
    const res = await start();
    expect(res.headers.getSetCookie().join(';')).toContain('state');
  });

  it('turns back to the sign-in page with a flag when sign-in cannot start', async () => {
    restore();
    restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, {
      ...AUTH_ENV,
      GOOGLE_OAUTH_CLIENT_ID: '',
      GOOGLE_OAUTH_CLIENT_SECRET: '',
    });
    const res = await start();
    expect(res.headers.get('location')).toBe(
      'https://plumbline.apps.mrida.ng/login?error=auth',
    );
  });
});
