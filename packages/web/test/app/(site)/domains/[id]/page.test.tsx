import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { CHECKS } from '@/domain/modules/checks';
import { NOT_FOUND, redirectedTo } from '../../../../helpers/redirect';
import { AUTH_ENV, pageSession, signUp } from '../../../../helpers/session';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { htmlAt } from '../../../../helpers/render';
import { graphOf } from '../../../../helpers/graph';
import type { Domain } from '@/domain/modules/domains';
import type { Database } from '@/domain/db';
import type { ReactElement } from 'react';

/** Matches the CSP check checkbox rendered as checked. */
const CSP_CHECKBOX_CHECKED_PATTERN =
  /id="check-csp"[^>]* checked="" value="csp"/u;

/** Matches the ETag check checkbox carrying the checks name. */
const ETAG_CHECKBOX_NAMED_PATTERN =
  /id="check-etag"[^>]* name="checks" value="etag"/u;

const { default: DomainPage, metadata } =
  await import('@/app/(site)/domains/[id]/page');

let db: Database;
let restore: () => void;
let raw: ReturnType<typeof sqliteD1>['raw'];
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;
let domain: Domain;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  db = createDatabase(made.d1);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...pageSession(() => cookie),
  });
  cookie = await signUp(raw, 1);
  ({ domain } = await graphOf(db).domains.repository.addDomain(
    1,
    'example.com',
  ));
});

afterEach(() => restore());

/** Render the page for a domain id and the picked report. */
async function render(
  id: string,
  reportText?: string,
  view?: string,
): Promise<ReactElement> {
  return DomainPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve({
      ...(reportText === undefined ? {} : { report: reportText }),
      ...(view === undefined ? {} : { view }),
    }),
  });
}

/** The page's HTML. */
async function page(
  id = domain.id,
  reportText?: string,
  view?: string,
): Promise<string> {
  return htmlAt(await render(id, reportText, view), {
    pathname: `/domains/${id}`,
  });
}

/** Save a report of the domain with this many failed checks. */
async function report(failed: number, message = 'No CSP') {
  return graphOf(db).reports.records.saveReport(1, domain.id, {
    url: 'https://example.com/',
    passed: 0,
    warned: 0,
    failed,
    skipped: 0,
    outcomes: [
      {
        id: 'csp',
        status: 'failed',
        findings: [
          { resource: 'https://example.com/', message, level: 'error' },
        ],
      },
    ],
  });
}

describe('DomainPage', () => {
  it('has a tab title', () => {
    expect(metadata.title).toBe('Domain');
  });

  it('sends someone not signed in to sign in and back to this domain', async () => {
    cookie = null;
    const back = `/domains/${domain.id}`;
    await expect(render(domain.id)).rejects.toEqual(
      redirectedTo(`/auth/login?returnTo=${encodeURIComponent(back)}`),
    );
  });

  it('is not found for an id that is not a domain id', async () => {
    await expect(render('not-an-id')).rejects.toEqual(NOT_FOUND);
  });

  it('is not found for someone else’s domain', async () => {
    cookie = await signUp(raw, 2);
    await expect(render(domain.id)).rejects.toEqual(NOT_FOUND);
  });

  it('is headed with the domain', async () => {
    expect(await page()).toContain('example.com</h1>');
  });

  it('counts the checks chosen for the domain, on the button that opens the choice', async () => {
    await graphOf(db).domains.repository.setDomainChecks(1, domain.id, ['csp']);
    expect(await page()).toContain(`Choose checks (1/${CHECKS.length})`);
  });

  it('offers to run the chosen checks', async () => {
    expect(await page()).toContain(`Run ${CHECKS.length} checks`);
  });

  it('says there is no report yet', async () => {
    expect(await page()).toContain('No report yet');
  });

  it('draws the newest report in full', async () => {
    await report(1, 'older');
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
    await report(1, 'newest');
    const out = await page();
    expect(out).toContain('newest');
    expect(out).not.toContain('older');
  });

  it('draws the report that was picked', async () => {
    const older = await report(1, 'older');
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
    await report(1, 'newest');
    expect(await page(domain.id, older.id)).toContain('older');
  });

  it('marks the report shown in the history of runs', async () => {
    const saved = await report(2);
    expect(await page()).toMatch(
      new RegExp(
        String.raw`aria-current="true"[^>]*href="/domains/${domain.id}\?report=${saved.id}"|href="/domains/${domain.id}\?report=${saved.id}"[^>]*aria-current="true"`,
        'u',
      ),
    );
  });

  it('draws the newest report for a picked id that is not a report id', async () => {
    await report(1, 'newest');
    expect(await page(domain.id, 'nope')).toContain('newest');
  });

  it('draws no report for a picked report that does not exist', async () => {
    await report(1);
    expect(await page(domain.id, crypto.randomUUID())).not.toContain(
      'Results for',
    );
  });

  it('lists every check in the form, ticked as chosen', async () => {
    await graphOf(db).domains.repository.setDomainChecks(1, domain.id, ['csp']);
    expect(await page(domain.id, undefined, 'settings')).toMatch(
      CSP_CHECKBOX_CHECKED_PATTERN,
    );
  });

  it('leaves the checks that were not chosen unticked', async () => {
    await graphOf(db).domains.repository.setDomainChecks(1, domain.id, ['csp']);
    expect(await page(domain.id, undefined, 'settings')).toMatch(
      ETAG_CHECKBOX_NAMED_PATTERN,
    );
  });

  it('does not offer to remove the domain: domains come from GitHub', async () => {
    expect(await page()).not.toContain('Remove domain');
  });

  it('sends a domain found in a repository to the repository’s page, at that site', async () => {
    const { domain: found } = await graphOf(db).domains.repository.addDomain(
      1,
      'found.example.com',
      'acme/site',
    );
    await expect(render(found.id)).rejects.toEqual(
      redirectedTo('/repos/acme/site?site=found.example.com'),
    );
  });

  it('keeps the report picked when it sends the person on', async () => {
    const { domain: found } = await graphOf(db).domains.repository.addDomain(
      1,
      'found.example.com',
      'acme/site',
    );
    const picked = crypto.randomUUID();
    await expect(render(found.id, picked)).rejects.toEqual(
      redirectedTo(`/repos/acme/site?site=found.example.com&report=${picked}`),
    );
  });
});
