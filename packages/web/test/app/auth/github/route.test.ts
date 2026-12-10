import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/auth/github/route';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV } from '../../../helpers/session';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, {
    ...AUTH_ENV,
    GITHUB_CLIENT_ID: 'gh-client',
    GITHUB_CLIENT_SECRET: 'gh-secret',
  });
});
afterEach(() => restore());

describe('GET /auth/github', () => {
  it('sends the browser to GitHub, coming back to the library’s callback', async () => {
    const res = await GET(
      new Request('https://plumbline.apps.mrida.ng/auth/github'),
    );
    const target = new URL(res.headers.get('location') ?? '');
    expect(`${target.origin}${target.pathname}`).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(target.searchParams.get('client_id')).toBe('gh-client');
    expect(target.searchParams.get('redirect_uri')).toBe(
      'https://plumbline.apps.mrida.ng/api/auth/callback/github',
    );
  });

  it('turns back to the sign-in page when GitHub is not set up here', async () => {
    restore();
    restore = installCloudflareContext(
      sqliteD1(...APP_MIGRATIONS).d1,
      AUTH_ENV,
    );
    const res = await GET(
      new Request('https://plumbline.apps.mrida.ng/auth/github'),
    );
    expect(res.headers.get('location')).toBe(
      'https://plumbline.apps.mrida.ng/login?error=auth',
    );
  });
});
