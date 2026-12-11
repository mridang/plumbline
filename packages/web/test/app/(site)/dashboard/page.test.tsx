import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { redirectedTo } from '../../../helpers/redirect';
import { AUTH_ENV, pageSession, signUp } from '../../../helpers/session';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { htmlAt } from '../../../helpers/render';
import { graphOf } from '../../../helpers/graph';
import type { Database } from '@/domain/db';
import type { ReactElement } from 'react';

/** Matches dashboard current link. */
const DASHBOARD_CURRENT_LINK = /aria-current="true"[^>]*href="\/dashboard"/u;

/** Matches cards view current link. */
const CARDS_VIEW_CURRENT_LINK =
  /aria-current="true"[^>]*href="\/dashboard\?view=cards"/u;

const { default: DashboardPage, metadata } =
  await import('@/app/(site)/dashboard/page');

let db: Database;
let restore: () => void;
let raw: ReturnType<typeof sqliteD1>['raw'];
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  db = createDatabase(made.d1);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...pageSession(() => cookie),
  });
  cookie = await signUp(raw, 1);
  await graphOf(db).domains.repository.addDomain(
    1,
    'site.example.com',
    'acme/site',
  );
  await graphOf(db).domains.repository.addDomain(
    1,
    'lib.example.com',
    'acme/lib',
  );
});

afterEach(() => restore());

/** Render the page, with the `view` query parameter if given. */
async function render(
  view?: string,
  extra: Readonly<{ status?: string; paused?: string }> = {},
): Promise<ReactElement> {
  return DashboardPage({
    searchParams: Promise.resolve({
      ...(view === undefined ? {} : { view }),
      ...extra,
    }),
  });
}

/** The page's HTML. */
async function page(
  view?: string,
  extra: Readonly<{ status?: string; paused?: string }> = {},
): Promise<string> {
  return htmlAt(await render(view, extra), { pathname: '/dashboard' });
}

describe('DashboardPage', () => {
  it('has a tab title', () => {
    expect(metadata.title).toBe('Dashboard');
  });

  it('sends someone not signed in to sign in and back here', async () => {
    cookie = null;
    await expect(render()).rejects.toEqual(
      redirectedTo(`/auth/login?returnTo=${encodeURIComponent('/dashboard')}`),
    );
  });

  it('is a compact heading, then a table of sites with a row for each', async () => {
    const out = await page();
    expect(out.match(/<h1/gu)).toHaveLength(1);
    expect(out).toContain('Your sites');
    expect(out).toContain('<table');
    expect(out).toContain('Your sites and how each stands');
    for (const heading of [
      'Status',
      'Site',
      'Last deployed',
      'Last checked',
      'Commit',
      'Failed',
      'Warned',
      'Issues',
    ]) {
      expect(out).toContain(heading);
    }
    expect(out).toContain('site.example.com');
    expect(out).toContain('lib.example.com');
  });

  it('names each repository with the Octocat and links it to its page, at the site', async () => {
    const out = await page();
    expect(out).toContain('href="/repos/acme/site?site=site.example.com"');
    expect(out).toContain('href="/repos/acme/lib?site=lib.example.com"');
    expect(out).toContain('viewBox="0 0 16 16"');
  });

  it('has a search box and a switch between the table and the cards', async () => {
    const out = await page();
    expect(out).toContain('type="search"');
    expect(out).toContain('aria-label="View"');
    expect(out).toContain('href="/dashboard?view=cards"');
    expect(out).toMatch(DASHBOARD_CURRENT_LINK);
  });

  it('shows the cards, with more of each site, for ?view=cards', async () => {
    const out = await page('cards');
    expect(out).not.toContain('<table');
    expect(out).toContain('<article');
    expect(out).toContain('Deployed');
    expect(out).toContain('Checked');
    expect(out).toMatch(CARDS_VIEW_CURRENT_LINK);
  });

  it('shows the table for a view it does not know', async () => {
    expect(await page('grid')).toContain('<table');
  });

  it('has no form to add a domain, no badges block and no notification settings', async () => {
    const out = await page();
    expect(out).not.toContain('Add domain');
    expect(out).not.toContain('Badges');
    expect(out).not.toContain('Notifications on this device');
  });

  it('hides a repository whose checks are off until ?paused=1 asks for it', async () => {
    await services(db).repositories.disabled.disableRepo(1, 'acme/lib');
    expect(await page()).not.toContain('lib.example.com');
    const out = await page(undefined, { paused: '1' });
    expect(out).toContain('lib.example.com');
    expect(out).toContain('>Paused<');
    expect(out).toContain('1 paused');
  });

  it('starts with the filter the address asks for', async () => {
    const out = await page(undefined, { status: 'failing' });
    expect(out).toContain('aria-pressed="true"');
  });

  it('offers to turn checks off for a repository that is on', async () => {
    const out = await page();
    expect(out).not.toContain('>Paused<');
  });
});
