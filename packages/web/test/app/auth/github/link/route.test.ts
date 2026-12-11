import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { NextRequest } from 'next/server';

import { GET } from '@/app/auth/github/link/route';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { GITHUB_ENV } from '../../../../domain/modules/github/github-test-kit';
import { AUTH_ENV, signUp } from '../../../../helpers/session';

/** Matches http only flag. */
const HTTP_ONLY_FLAG = /httponly/iu;

/** Matches secure flag. */
const SECURE_FLAG = /secure/iu;

/** Matches github state prefix. */
const GITHUB_STATE_PREFIX = /^github\./u;

let restore: () => void;
let made: ReturnType<typeof sqliteD1>;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;
afterEach(() => restore());

const get = async (query = '') =>
  GET(
    new NextRequest(`https://plumbline.test/auth/github/link${query}`, {
      headers: cookie ? { cookie } : {},
    }),
  );

describe('GET /auth/github/link', () => {
  beforeEach(async () => {
    made = sqliteD1(...APP_MIGRATIONS);
    restore = installCloudflareContext(made.d1, {
      ...AUTH_ENV,
      ...GITHUB_ENV,
    });
    cookie = await signUp(made.raw, 1);
  });

  it('sends the person to approve the app, keeping the state in a cookie', async () => {
    const res = await get();
    const target = new URL(res.headers.get('location') ?? '');
    expect(target.origin + target.pathname).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(target.searchParams.get('redirect_uri')).toBe(
      'https://plumbline.test/auth/github/link/callback',
    );
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(
      `plumbline_github_state=${target.searchParams.get('state')}`,
    );
    expect(setCookie).toMatch(HTTP_ONLY_FLAG);
    expect(setCookie).toMatch(SECURE_FLAG);
  });

  it('sends the person to install the app with ?install', async () => {
    const res = await get('?install=1');
    const target = new URL(res.headers.get('location') ?? '');
    expect(target.pathname).toBe('/apps/plumbline-test/installations/new');
    expect(target.searchParams.get('state')).toMatch(GITHUB_STATE_PREFIX);
  });

  it('sends someone who is not signed in to sign in first', async () => {
    cookie = null;
    const res = await get();
    expect(res.headers.get('location')).toBe(
      'https://plumbline.test/auth/login?returnTo=%2Fgithub',
    );
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('says so when GitHub is not set up', async () => {
    restore();
    restore = installCloudflareContext(made.d1, AUTH_ENV);
    const res = await get();
    expect(res.headers.get('location')).toBe(
      'https://plumbline.test/github?error=unavailable',
    );
  });
});
