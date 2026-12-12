import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { NOT_FOUND, redirectedTo } from '../../../../../helpers/redirect';
import { AUTH_ENV, pageSession, signUp } from '../../../../../helpers/session';

import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { htmlAt } from '../../../../../helpers/render';
import { graphOf } from '../../../../../helpers/graph';
import type { Database } from '@/domain/db';
import type { ReactElement } from 'react';

/** Matches the repository heading with its icon and site label. */
const REPO_HEADING_WITH_ICON_PATTERN =
  /<h1[^>]*>.*viewBox="0 0 16 16".*site<\/span>/su;

/** Matches the run checks button label with its count. */
const RUN_CHECKS_BUTTON_PATTERN = /Run \d+ checks/u;

/** Matches the selected site tab linking to the repository site. */
const SELECTED_SITE_TAB_PATTERN =
  /aria-selected="true"[^>]*href="\/repos\/acme\/site\?site=www\.example\.com"/u;

const { default: RepoPage, metadata } =
  await import('@/app/(site)/repos/[owner]/[repo]/page');

let db: Database;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  const { d1, raw } = sqliteD1(...APP_MIGRATIONS);
  db = createDatabase(d1);
  restore = installCloudflareContext(d1, {
    ...AUTH_ENV,
    ...pageSession(() => cookie),
  });
  cookie = await signUp(raw, 1);
  await graphOf(db).domains.repository.addDomain(
    1,
    'site.example.com',
    'acme/site',
  );
});

afterEach(() => restore());

/** Render the page for a repository. */
async function render(
  owner: string,
  repo: string,
  query: { site?: string; report?: string; view?: string } = {},
): Promise<ReactElement> {
  return RepoPage({
    params: Promise.resolve({ owner, repo }),
    searchParams: Promise.resolve(query),
  });
}

/** The page's HTML. */
async function page(
  owner = 'acme',
  repo = 'site',
  query: { site?: string; report?: string; view?: string } = {},
): Promise<string> {
  return htmlAt(await render(owner, repo, query), {
    pathname: `/repos/${owner}/${repo}`,
  });
}

describe('RepoPage, a deployment with no address', () => {
  it('says which environment reports none and how to fix it', async () => {
    await graphOf(db).repositories.deployGaps.noteGap('acme/site', 'prd_foo');
    const html = await page();
    expect(html).toContain(
      'The prd_foo deployment of this repository reports no address.',
    );
    expect(html).toContain('url:');
    expect(html).toContain('sites:');
  });

  it('names every environment when there are several', async () => {
    await graphOf(db).repositories.deployGaps.noteGap('acme/site', 'prd_foo');
    await graphOf(db).repositories.deployGaps.noteGap('acme/site', 'micro_svc');
    expect(await page()).toContain(
      'The micro_svc, prd_foo deployments of this repository report no address.',
    );
  });

  it('says nothing once the environment reports an address, or for another repository', async () => {
    await graphOf(db).repositories.deployGaps.noteGap('acme/site', 'prd_foo');
    await graphOf(db).repositories.deployGaps.noteGap(
      'acme/other',
      'production',
    );
    await graphOf(db).repositories.deployGaps.clearGap('acme/site', 'prd_foo');
    expect(await page()).not.toContain('reports no address');
  });
});

describe('RepoPage', () => {
  it('has a tab title', () => {
    expect(metadata.title).toBe('Repository');
  });

  it('sends someone not signed in to sign in and back to this repository', async () => {
    cookie = null;
    await expect(render('acme', 'site')).rejects.toEqual(
      redirectedTo(
        `/auth/login?returnTo=${encodeURIComponent('/repos/acme/site')}`,
      ),
    );
  });

  it('is not found for a name that cannot be a repository', async () => {
    await expect(render('acme', '..')).rejects.toEqual(NOT_FOUND);
  });

  it('is not found for a repository the person cannot see', async () => {
    await graphOf(db).domains.repository.addDomain(
      2,
      'other.example.com',
      'acme/other',
    );
    await expect(render('acme', 'other')).rejects.toEqual(NOT_FOUND);
  });

  it('is headed with the Octocat and the repository, and links to it on GitHub', async () => {
    const out = await page();
    expect(out).toMatch(REPO_HEADING_WITH_ICON_PATTERN);
    expect(out).toContain('href="https://github.com/acme/site"');
    expect(out).toContain('View on GitHub');
  });

  it('keeps the badge behind a small button, with no badge section on the page', async () => {
    const out = await page();
    expect(out).toContain('>Badge<');
    expect(out).not.toContain('This is how it looks');
    expect(out).not.toContain('id="badge"');
  });

  it('shows one site with no tab bar', async () => {
    const out = await page();
    expect(out).not.toContain('role="tablist"');
    expect(out).toContain('site.example.com');
  });

  it('lets the person run the checks for a site they keep, and choose its checks', async () => {
    const out = await page();
    expect(out).toContain('site.example.com');
    expect(out).toMatch(RUN_CHECKS_BUTTON_PATTERN);
    expect(out).toContain('Choose checks (');
    expect(out).toContain('view=settings');
  });

  it('shows the choice of checks, in place of the results, for ?view=settings', async () => {
    const out = await page('acme', 'site', { view: 'settings' });
    expect(out).toContain('Checks that run for site.example.com');
    expect(out).toContain('Back to results');
    expect(out).not.toContain('No report yet');
  });

  it('says there is no report yet, and how to make one', async () => {
    const out = await page();
    expect(out).toContain('No report yet');
  });

  it('has a tab for each site when there are several, the one asked for selected', async () => {
    await graphOf(db).domains.repository.addDomain(
      1,
      'www.example.com',
      'acme/site',
    );
    const out = await page('acme', 'site', { site: 'www.example.com' });
    expect(out).toContain('role="tablist"');
    expect(out.match(/role="tab"/gu)).toHaveLength(2);
    expect(out).toMatch(SELECTED_SITE_TAB_PATTERN);
    expect(out).toContain('aria-label="www.example.com"');
    expect(out).toContain('role="tabpanel"');
  });

  it('shows the first site when the address asks for one that is not there', async () => {
    await graphOf(db).domains.repository.addDomain(
      1,
      'www.example.com',
      'acme/site',
    );
    const out = await page('acme', 'site', { site: 'nothing.example.com' });
    expect(out.match(/aria-selected="true"/gu)).toHaveLength(1);
  });

  it('shows how a site someone else keeps stands, without controls', async () => {
    await graphOf(db).domains.repository.addDomain(
      2,
      'theirs.example.com',
      'acme/site',
    );
    await graphOf(db).repositories.access.replaceAccess(1, ['acme/site']);
    const out = await page();
    expect(out).toContain('Other sites of this repository');
    expect(out).toContain('theirs.example.com');
    expect(out).not.toContain('id="site-theirs');
  });

  it('shows the history of the sites the person keeps, and not of others’', async () => {
    await graphOf(db).domains.repository.addDomain(
      2,
      'theirs.example.com',
      'acme/site',
    );
    await graphOf(db).repositories.access.replaceAccess(1, ['acme/site']);
    const out = await page();
    expect(out).toContain('site.example.com');
    expect(out).not.toContain('aria-label="theirs.example.com"');
  });
});
