import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { NextRequest } from 'next/server';
import { GET } from '@/app/auth/github/link/callback/route';
import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import {
  DEPLOYED_APP,
  GITHUB_ENV,
  FakeGitHub,
} from '../../../../../domain/modules/github/github-test-kit';
import { AUTH_ENV, signUp } from '../../../../../helpers/session';
import { captureLogs } from '../../../../../helpers/logs';
import { graphOf } from '../../../../../helpers/graph';

captureLogs();

/** Matches the GitHub state cookie being cleared. */
const CLEARED_STATE_COOKIE_PATTERN = /plumbline_github_state=;/u;

const github = new FakeGitHub();

let restore: () => void;
let made: ReturnType<typeof sqliteD1>;
/** The Cookie header of the signed-in caller, or null for nobody. */
let signedIn: string | null;

beforeEach(async () => {
  made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...GITHUB_ENV,
    fetcher: github.fetcher,
  });
  signedIn = await signUp(made.raw, 7);
});

afterEach(() => restore());

const call = async (
  query: string,
  state: string | null = 'plumbline_github_state=github.abc',
) =>
  GET(
    new NextRequest(
      `https://plumbline.test/auth/github/link/callback${query}`,
      {
        headers: {
          cookie: [state, signedIn].filter(Boolean).join('; '),
        },
      },
    ),
  );

describe('GET /auth/github/link/callback', () => {
  it('links the GitHub account to the signed-in person, records their installations and reads their repositories', async () => {
    github.answers(DEPLOYED_APP);
    const res = await call('?code=c1&state=github.abc');
    expect(res.headers.get('location')).toBe('https://plumbline.test/github');
    expect(res.headers.get('set-cookie')).toMatch(CLEARED_STATE_COOKIE_PATTERN);
    expect(
      made.raw.prepare('SELECT user_id, repo FROM user_repositories').all(),
    ).toEqual([{ user_id: 7, repo: 'acme/site' }]);
    const db = createDatabase(made.d1);
    expect(await graphOf(db).github.links.getLink(7)).toMatchObject({
      github_id: 9,
      login: 'mridang',
    });
    const installations = await graphOf(db).github.links.listInstallations(7);
    expect(installations.map((index) => index.installation_id)).toEqual([5]);
    const repos = await graphOf(db).github.links.listRepos(7);
    expect(repos.map((r) => r.hosts)).toEqual([['site.example.com']]);
    const domains = await graphOf(db).domains.repository.listDomains(7);
    expect(domains.map((d) => [d.host, d.repo])).toEqual([
      ['site.example.com', 'acme/site'],
    ]);
  });

  it('refuses a state that does not match the cookie, or has no cookie', async () => {
    const mismatch = await call('?code=c1&state=github.other');
    expect(mismatch.headers.get('location')).toBe(
      'https://plumbline.test/github?error=state',
    );
    const noCookie = await call('?code=c1&state=github.abc', null);
    expect(noCookie.headers.get('location')).toBe(
      'https://plumbline.test/github?error=state',
    );
    const noState = await call('?code=c1');
    expect(noState.headers.get('location')).toBe(
      'https://plumbline.test/github?error=state',
    );
  });

  it('sends someone who is not signed in to sign in', async () => {
    signedIn = null;
    const response = await call('?code=c1&state=github.abc');
    expect(response.headers.get('location')).toBe(
      'https://plumbline.test/auth/login?returnTo=%2Fgithub',
    );
  });

  it('asks to try again when GitHub sent no code', async () => {
    const response = await call('?state=github.abc');
    expect(response.headers.get('location')).toBe(
      'https://plumbline.test/github?error=code',
    );
  });

  it('says so when the GitHub account belongs to someone else', async () => {
    github.answers(DEPLOYED_APP);
    made.raw
      .prepare(
        "INSERT INTO github_links VALUES (3, 9, 'mridang', 'now', 'now')",
      )
      .run();
    const response = await call('?code=c1&state=github.abc');
    expect(response.headers.get('location')).toBe(
      'https://plumbline.test/github?error=taken',
    );
  });

  it('reports a failure to reach GitHub without details', async () => {
    github.answers({
      'https://github.com/login/oauth/access_token': () =>
        new Response('no', { status: 500 }),
    });
    const response = await call('?code=c1&state=github.abc');
    expect(response.headers.get('location')).toBe(
      'https://plumbline.test/github?error=failed',
    );
  });

  it('says so when the connection worked but no installation could be read', async () => {
    github.answers({
      ...DEPLOYED_APP,
      'https://api.github.com/app/installations/5/access_tokens': () =>
        new Response('{}', { status: 401 }),
    });
    const response = await call('?code=c1&state=github.abc');
    expect(response.headers.get('location')).toBe(
      'https://plumbline.test/github?error=read',
    );
  });

  it('says so when GitHub is not set up', async () => {
    restore();
    restore = installCloudflareContext(made.d1, AUTH_ENV);
    const response = await call('?code=c1&state=github.abc');
    expect(response.headers.get('location')).toBe(
      'https://plumbline.test/github?error=unavailable',
    );
  });
});
