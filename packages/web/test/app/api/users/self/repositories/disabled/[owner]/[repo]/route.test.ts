import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import {
  DELETE,
  PUT,
} from '@/app/api/users/self/repositories/disabled/[owner]/[repo]/route';

import { APP_MIGRATIONS } from '../../../../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  settleBackground,
  sqliteD1,
} from '../../../../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../../../../helpers/session';
import { graphOf } from '../../../../../../../../helpers/graph';

const ORIGIN = 'https://plumbline.test';

let db: ReturnType<typeof createDatabase>;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  cookie = await signUp(made.raw, 7);
  db = createDatabase(made.d1);
  await graphOf(db).domains.repository.addDomain(
    7,
    'site.example.com',
    'acme/site',
  );
  await graphOf(db).github.links.saveInstallation(7, 70, 'acme');
  await graphOf(db).github.links.saveRepos(7, 70, [
    { full_name: 'acme/site', default_branch: 'main', hosts: [] },
  ]);
  await graphOf(db).github.links.saveInstallation(9, 90, 'acme');
  await graphOf(db).github.links.saveRepos(9, 90, [
    { full_name: 'acme/theirs', default_branch: 'main', hosts: [] },
  ]);
  await graphOf(db).domains.repository.addDomain(
    7,
    'theirs.example.com',
    'acme/theirs',
  );
});

afterEach(() => restore());

/** A request to turn the checks of `owner/repo` off (PUT) or on (DELETE). */
const call = async (
  method: 'PUT' | 'DELETE',
  owner: string,
  repo: string,
  headers: Record<string, string> = {},
  as: string | null = cookie,
) =>
  (method === 'PUT' ? PUT : DELETE)(
    new Request(
      `${ORIGIN}/api/users/self/repositories/disabled/${owner}/${repo}`,
      { method, headers: { ...(as ? { cookie: as } : {}), ...headers } },
    ),
    { params: Promise.resolve({ owner, repo }) },
  );

describe('PUT /api/users/self/repositories/disabled/{owner}/{repo}', () => {
  it('turns the checks off with 204, also the second time', async () => {
    const first = await call('PUT', 'acme', 'site');
    expect(first.status).toBe(204);
    const second = await call('PUT', 'acme', 'site');
    expect(second.status).toBe(204);
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/site'),
    ).toBe(true);
    await settleBackground();
  });

  it('answers 404 as a problem for a repository the person cannot see', async () => {
    const response = await call('PUT', 'acme', 'other');
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/other'),
    ).toBe(false);
  });

  it('answers 403 as a problem, and changes nothing, for a repository the person sees but did not install the app for', async () => {
    const response = await call('PUT', 'acme', 'theirs');
    expect(response.status).toBe(403);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(await response.json()).toMatchObject({
      status: 403,
      detail:
        'Only the person who installed the app for this repository can switch its checks off.',
    });
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/theirs'),
    ).toBe(false);
  });

  it('answers 404 for a name that cannot be a repository', async () => {
    const res = await call('PUT', 'acme', '..');
    expect(res.status).toBe(404);
  });

  it('answers 401 without a session and 403 across sites', async () => {
    const signedOut = await call('PUT', 'acme', 'site', {}, null);
    expect(signedOut.status).toBe(401);
    const crossSite = await call('PUT', 'acme', 'site', {
      origin: 'https://evil.test',
    });
    expect(crossSite.status).toBe(403);
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/site'),
    ).toBe(false);
  });
});

describe('DELETE /api/users/self/repositories/disabled/{owner}/{repo}', () => {
  it('turns the checks on with 204', async () => {
    await services(db).repositories.disabled.disableRepo(7, 'acme/site');
    const res = await call('DELETE', 'acme', 'site');
    expect(res.status).toBe(204);
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/site'),
    ).toBe(false);
  });

  it('answers 404 when the checks were not off', async () => {
    const res = await call('DELETE', 'acme', 'site');
    expect(res.status).toBe(404);
  });

  it('answers 404 for a repository the person cannot see, and leaves it off', async () => {
    await services(db).repositories.disabled.disableRepo(9, 'acme/other');
    const res = await call('DELETE', 'acme', 'other');
    expect(res.status).toBe(404);
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/other'),
    ).toBe(true);
  });

  it('answers 403, and leaves the checks off, for a repository the person sees but did not install the app for', async () => {
    await services(db).repositories.disabled.disableRepo(9, 'acme/theirs');
    const response = await call('DELETE', 'acme', 'theirs');
    expect(response.status).toBe(403);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/theirs'),
    ).toBe(true);
  });

  it('answers 403 before 404 for a repository the person sees but did not install, even when its checks are on', async () => {
    const res = await call('DELETE', 'acme', 'theirs');
    expect(res.status).toBe(403);
  });

  it('answers 401 without a session', async () => {
    cookie = null;
    const res = await call('DELETE', 'acme', 'site');
    expect(res.status).toBe(401);
  });
});
