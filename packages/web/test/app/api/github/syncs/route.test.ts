import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { POST } from '@/app/api/github/syncs/route';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../helpers/session';
import {
  DEPLOYED_APP,
  GITHUB_ENV,
  FakeGitHub,
} from '../../../../domain/modules/github/github-test-kit';
import { captureLogs } from '../../../../helpers/logs';
import { graphOf } from '../../../../helpers/graph';

captureLogs();

const github = new FakeGitHub();

const ORIGIN = 'https://plumbline.test';

let made: ReturnType<typeof sqliteD1>;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...GITHUB_ENV,
    fetcher: github.fetcher,
  });
  cookie = await signUp(made.raw, 7);
});
afterEach(() => restore());

const post = async (
  headers: Record<string, string> = {},
  as: string | null = cookie,
) =>
  POST(
    new Request(`${ORIGIN}/api/github/syncs`, {
      method: 'POST',
      headers: { ...(as ? { cookie: as } : {}), ...headers },
    }),
  );
describe('POST /api/github/syncs', () => {
  it('reads the installations again and says what was found, in snake_case', async () => {
    const db = createDatabase(made.d1);
    await graphOf(db).github.links.linkAccount(7, { id: 9, login: 'mridang' });
    made.raw
      .prepare(
        "INSERT INTO github_installations (installation_id, user_id, account_login, created_at, updated_at) VALUES (5, 7, 'acme', 'now', 'now')",
      )
      .run();
    github.answers(DEPLOYED_APP);
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      repositories: 1,
      deployed: 1,
      domains_added: 1,
    });
  });

  it('answers 502 as a problem naming the installation when none could be read', async () => {
    const db = createDatabase(made.d1);
    await graphOf(db).github.links.linkAccount(7, { id: 9, login: 'mridang' });
    made.raw
      .prepare(
        "INSERT INTO github_installations (installation_id, user_id, account_login, created_at, updated_at) VALUES (5, 7, 'acme', 'now', 'now')",
      )
      .run();
    github.answers({
      'https://api.github.com': () => new Response('{}', { status: 401 }),
    });
    const response = await post();
    expect(response.status).toBe(502);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(await response.json()).toMatchObject({
      detail: 'acme: GitHub refused an installation token (401)',
    });
  });

  it('answers 401 as a problem without a session, and 403 across sites', async () => {
    const refused = await post({}, null);
    expect(refused.status).toBe(401);
    expect(refused.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    const crossSite = await post({ origin: 'https://evil.test' });
    expect(crossSite.status).toBe(403);
  });

  it('answers 503 as a problem when the site has no GitHub settings', async () => {
    restore();
    restore = installCloudflareContext(made.d1, AUTH_ENV);
    const response = await post();
    expect(response.status).toBe(503);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
  });
});
