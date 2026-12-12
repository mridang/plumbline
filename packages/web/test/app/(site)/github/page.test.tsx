import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';
import { account, user } from '@/domain/db/schema';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { GITHUB_ENV } from '../../../domain/modules/github/github-test-kit';
import { redirectedTo } from '../../../helpers/redirect';
import { AUTH_ENV, pageSession, signUp } from '../../../helpers/session';
import { htmlAt } from '../../../helpers/render';
import { graphOf } from '../../../helpers/graph';
import type { Database } from '@/domain/db';

const { default: GitHubPage, metadata } =
  await import('@/app/(site)/github/page');

let db: Database;
let restore: () => void;
let raw: ReturnType<typeof sqliteD1>['raw'];
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

/** Install the Worker environment with `env`. */
async function setUp(env: Record<string, unknown>): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- restore is assigned on the first call, and TypeScript types the let as always set
  restore?.();
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  db = createDatabase(made.d1);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...env,
    ...pageSession(() => cookie),
  });
  cookie = await signUp(raw, 1, 'a@b.com');
}

beforeEach(async () => {
  await setUp(GITHUB_ENV);
});

afterEach(() => restore());

/** The search params Next hands the page, as a promise. */
async function searchParamsOf(
  error?: string,
): Promise<{ error: string | undefined }> {
  return { error };
}

/** The page as it renders for the current user. */
async function page(error?: string): Promise<string> {
  return htmlAt(await GitHubPage({ searchParams: searchParamsOf(error) }), {
    pathname: '/github',
  });
}

describe('GitHubPage', () => {
  it('is titled Manage GitHub', () => {
    expect(metadata.title).toBe('Manage GitHub');
  });

  it('sends someone not signed in to sign in and back here', async () => {
    cookie = null;
    await expect(page()).rejects.toEqual(
      redirectedTo('/auth/login?returnTo=%2Fgithub'),
    );
  });

  it('says GitHub is not set up when the settings are missing', async () => {
    await setUp({});
    const out = await page();
    expect(out).toContain('GitHub is not set up on this site');
    expect(out).not.toContain('/auth/github/link');
  });

  it('offers to install the app or connect an existing installation', async () => {
    const out = await page();
    expect(out).toContain('href="/auth/github/link?install=1"');
    expect(out).toContain('Already installed? Connect');
  });

  it('says what went wrong when the callback left a flag', async () => {
    expect(await page('taken')).toContain('already connected to someone else');
    expect(await page('nonsense')).not.toContain('role="alert"');
  });

  it('shows the connected account, its installations and the deployed repositories linked to their domains', async () => {
    await graphOf(db).github.links.linkAccount(1, { id: 9, login: 'mridang' });
    await graphOf(db).github.links.saveInstallation(1, 5, 'acme');
    await graphOf(db).github.links.saveRepos(1, 5, [
      {
        full_name: 'acme/site',
        default_branch: 'main',
        hosts: ['site.example.com'],
      },
      { full_name: 'acme/lib', default_branch: 'main', hosts: [] },
    ]);
    const { domain } = await graphOf(db).domains.repository.addDomain(
      1,
      'site.example.com',
      'acme/site',
    );
    const out = await page();
    expect(out).toContain('mridang');
    expect(out).toContain('acme');
    expect(out).toContain('acme/site');
    expect(out).toContain('href="/repos/acme/site?site=site.example.com"');
    expect(out).toContain('viewBox="0 0 16 16"');
    expect(domain.id).toBeTruthy();
    expect(out).toContain('1 other repository with no deployment found');
    expect(out).not.toContain('Refresh from GitHub');
  });

  it('explains what counts as a deployment when none was found', async () => {
    await graphOf(db).github.links.linkAccount(1, { id: 9, login: 'mridang' });
    expect(await page()).toContain('None found yet');
  });

  it('says a host was not added when the domain limit stopped it', async () => {
    await graphOf(db).github.links.linkAccount(1, { id: 9, login: 'mridang' });
    await graphOf(db).github.links.saveRepos(1, 5, [
      {
        full_name: 'acme/site',
        default_branch: 'main',
        hosts: ['site.example.com'],
      },
    ]);
    expect(await page()).toContain('not added (site limit reached)');
  });

  it('shows nobody else’s repositories', async () => {
    await graphOf(db).github.links.linkAccount(1, { id: 9, login: 'mridang' });
    await graphOf(db).github.links.saveRepos(2, 6, [
      {
        full_name: 'other/secret',
        default_branch: 'main',
        hosts: ['x.example.com'],
      },
    ]);
    expect(await page()).not.toContain('other/secret');
  });

  it('offers a Google person to disconnect their GitHub account', async () => {
    await graphOf(db).github.links.linkAccount(1, { id: 9, login: 'mridang' });
    const out = await page();
    expect(out).toContain('Disconnect GitHub');
    expect(out).toContain('a@b.com');
  });

  it('does not ask a person who signed in with GitHub to connect it again, or to disconnect it', async () => {
    raw
      .prepare(
        "UPDATE users SET email = '9+mridang@users.noreply.github.com' WHERE id = 1",
      )
      .run();
    const signIn = db.insert(user).values({
      id: 'u1',
      name: 'mridang',
      email: '9+mridang@users.noreply.github.com',
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      appUserId: 1,
    });
    await signIn;
    const linked = db.insert(account).values({
      id: 'a1',
      accountId: '9',
      providerId: 'github',
      userId: 'u1',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await linked;
    await graphOf(db).github.links.linkAccount(1, { id: 9, login: 'mridang' });
    await graphOf(db).github.links.saveInstallation(1, 5, 'acme');
    const out = await page();
    expect(out).not.toContain('Connect GitHub');
    expect(out).not.toContain('Already installed? Connect');
    expect(out).not.toContain('Disconnect GitHub');
    expect(out).toContain('Signed in with');
    expect(out).toContain('>GitHub<');
    expect(out).not.toContain('noreply');
    expect(out).toContain('acme');
  });
});
