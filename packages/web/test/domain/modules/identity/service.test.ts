import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { SITE_URL } from '@/domain/shell/site';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../helpers/session';
import {
  DEPLOYED_APP,
  GITHUB_ENV,
  FakeGitHub,
} from '../github/github-test-kit';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});

afterEach(() => restore());

describe('cookiesOf', () => {
  it('keeps the cookies of the library’s answer and drops the body headers', () => {
    const headers = services().identity.cookiesOf(
      new Response('{}', {
        headers: {
          'set-cookie': 'a=b',
          'content-type': 'application/json',
          'content-length': '2',
        },
      }),
    );
    expect(headers.get('set-cookie')).toBe('a=b');
    expect(headers.has('content-type')).toBe(false);
    expect(headers.has('content-length')).toBe(false);
  });
});

describe('instance', () => {
  it('is built once and handed back each time', () => {
    const { identity: auth } = services();
    expect(auth.instance).toBe(auth.instance);
  });
});

describe('refreshGitHubAccess', () => {
  let restoreGitHub: () => void;
  let made: ReturnType<typeof sqliteD1>;

  beforeEach(() => {
    const github = new FakeGitHub();
    github.answers(DEPLOYED_APP);
    made = sqliteD1(...APP_MIGRATIONS);
    restoreGitHub = installCloudflareContext(made.d1, {
      ...AUTH_ENV,
      ...GITHUB_ENV,
      fetcher: github.fetcher,
    });
  });

  afterEach(() => restoreGitHub());

  it('reads the repositories the person can reach into access', async () => {
    const cookie = await signUp(made.raw, 1);
    made.raw
      .prepare(
        "INSERT INTO account (id, account_id, provider_id, user_id, access_token, created_at, updated_at) SELECT 'gh', '9', 'github', id, 'gho_1', 0, 0 FROM user WHERE app_user_id = 1",
      )
      .run();
    await services().identity.refreshGitHubAccess(
      new Response(null, { headers: { 'set-cookie': `${cookie}; Path=/` } }),
    );
    expect(
      made.raw.prepare('SELECT user_id, repo FROM user_repositories').all(),
    ).toEqual([{ user_id: 1, repo: 'acme/site' }]);
  });
});

describe('redirect URIs', () => {
  let restoreRedirects: () => void;

  beforeEach(() => {
    restoreRedirects = installCloudflareContext(
      sqliteD1(...APP_MIGRATIONS).d1,
      { ...AUTH_ENV, ...GITHUB_ENV },
    );
  });

  afterEach(() => restoreRedirects());

  /** The redirect_uri a provider's authorization URL asks it to send people back to. */
  const redirectUriOf = async (provider: 'google' | 'github') => {
    const start = await services().identity.instance.api.signInSocial({
      body: { provider, callbackURL: '/' },
      headers: new Headers(),
      asResponse: true,
    });
    const { url }: { url: string } = await start.json();
    return new URL(url).searchParams.get('redirect_uri');
  };

  it('sends Google the path it has registered', async () => {
    expect(await redirectUriOf('google')).toBe(`${SITE_URL}/auth/callback`);
  });

  it('sends GitHub the path it has registered', async () => {
    expect(await redirectUriOf('github')).toBe(
      `${SITE_URL}/auth/github/callback`,
    );
  });
});
