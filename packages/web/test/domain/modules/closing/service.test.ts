import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { publisherOf } from '../../../helpers/suite-parts';

import { github, said } from '../../../helpers/fake-github';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../helpers/graph';
import type { SiteReport, StoredFinding } from '@/domain/modules/publishing';
import type { Level } from '@/domain/modules/levels';

const database = () => createDatabase(sqliteD1(...APP_MIGRATIONS).d1);

const publisher = publisherOf(database());

/** A database and its raw handle, for rows the app no longer writes. */
function withRaw() {
  const made = sqliteD1(...APP_MIGRATIONS);
  return { made, db: createDatabase(made.d1) };
}

const error: StoredFinding = {
  id: 'seo-viewport',
  severity: 'error',
  message: 'no viewport',
};
const other: StoredFinding = {
  id: 'seo-http-status',
  severity: 'error',
  message: 'status 500',
};

/** The rules of the tests: three checks on. */
const LEVELS: ReadonlyMap<string, Level> = new Map([
  ['seo-viewport', 'on'],
  ['seo-http-status', 'on'],
  ['seo-links', 'on'],
]);

const report = (
  findings: StoredFinding[],
  more: Partial<SiteReport> = {},
): SiteReport => ({
  repo: 'acme/site',
  host: 'site.test',
  sha: 'abc1234def',
  url: 'https://site.test/',
  level: 'error',
  levels: LEVELS,
  findings,
  source: null,
  problems: [],
  ...more,
});

/** Stores an open issue for a check, as the app would have after opening it. */
const open = async (
  db: ReturnType<typeof database>,
  check: string,
  number: number,
  signature = 'old',
  host = 'site.test',
  reopens = 0,
) =>
  services(db).issues.state.saveIssue('acme/site', host, check, {
    number,
    state: 'open',
    signature,
    reopens,
  });

describe('syncIssues: an issue a person closed', () => {
  const dismissed = async (
    db: ReturnType<typeof database>,
    signature: string,
    reopens: number,
  ) =>
    services(db).issues.state.saveIssue(
      'acme/site',
      'site.test',
      'seo-viewport',
      {
        number: 12,
        state: 'dismissed',
        signature,
        reopens,
      },
    );

  it('stays closed while it reports the same problem', async () => {
    const db = database();
    await dismissed(db, await publisher.signatureOf([error]), 1);
    const { api, requests } = github();
    await publisherOf(db).syncIssues(api, report([error]));
    expect(requests).toEqual([]);
  });

  it('is reopened when the problem changes, saying that it did', async () => {
    const db = database();
    await dismissed(db, 'something else', 1);
    const { api, requests } = github();
    const actions = await publisherOf(db).syncIssues(api, report([error]));
    expect(actions.get('seo-viewport')).toBe('reopened');
    expect(said(requests)[0]).toContain('different problem');
  });

  it('is left closed, however the problem changes, once the app has stopped reopening it', async () => {
    const db = database();
    await dismissed(db, 'something else', 3);
    const { api, requests } = github();
    await publisherOf(db).syncIssues(api, report([error]));
    expect(requests).toEqual([]);
  });

  it('is marked fixed when the problem is gone, so a later problem is a new one', async () => {
    const db = database();
    await dismissed(db, 'sig', 3);
    const { api, requests } = github();
    await publisherOf(db).syncIssues(api, report([]));
    expect(requests).toEqual([]);
    const issue = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      'seo-viewport',
    );
    expect(issue?.state).toBe('dismissed');
  });
});

describe('the issues of the old kind, one for each site', () => {
  const legacy = (state: string, number = 7) => {
    const { made, db } = withRaw();
    made.raw
      .prepare(
        'INSERT INTO suite_issues (repo, host, number, state, signature) VALUES (?, ?, ?, ?, ?)',
      )
      .run('acme/site', 'site.test', number, state, 'sig');
    return db;
  };

  it('closes the old issue with a note and opens one for each check that still fails', async () => {
    const db = legacy('open');
    const { api, requests } = github();
    await publisherOf(db).syncIssues(api, report([error, other]));
    expect(requests[0]).toMatchObject({
      method: 'PATCH',
      path: '/repos/acme/site/issues/7',
      body: { state: 'closed' },
    });
    expect(said(requests)[0]).toContain('one issue for each check');
    expect(
      requests.filter((r) => r.path === '/repos/acme/site/issues'),
    ).toHaveLength(2);
    expect(
      await services(db).issues.state.legacyIssueOf('acme/site', 'site.test'),
    ).toBeUndefined();
  });

  it('forgets an old issue a person had closed, without asking GitHub', async () => {
    const db = legacy('dismissed');
    const { api, requests } = github();
    await publisherOf(db).syncIssues(api, report([]));
    expect(requests).toEqual([]);
    expect(
      await services(db).issues.state.legacyIssueOf('acme/site', 'site.test'),
    ).toBeUndefined();
  });

  it('forgets an old issue that is gone from GitHub', async () => {
    const db = legacy('open');
    const { api } = github({ 'PATCH /repos/acme/site/issues/7': 404 });
    await publisherOf(db).syncIssues(api, report([]));
    expect(
      await services(db).issues.state.legacyIssueOf('acme/site', 'site.test'),
    ).toBeUndefined();
  });

  it('does it once: the next run finds nothing of the old kind', async () => {
    const db = legacy('open');
    const first = github();
    await publisherOf(db).syncIssues(first.api, report([]));
    const second = github();
    await publisherOf(db).syncIssues(second.api, report([]));
    expect(second.requests).toEqual([]);
  });

  it('no longer lists the old issue under any check', async () => {
    const { made, db } = withRaw();
    made.raw
      .prepare(
        "INSERT INTO suite_issues (repo, host, number, state, signature) VALUES ('acme/site', 'site.test', 7, 'open', 's')",
      )
      .run();
    made.raw
      .prepare(
        "INSERT INTO suite_issue_history (repo, host, number, state, opened_at, checks) VALUES ('acme/site', 'site.test', 7, 'open', '2026-01-01T00:00:00.000Z', '[\"seo-viewport\",\"seo-links\"]')",
      )
      .run();
    expect(
      await graphOf(db).issues.history.issuesOf('acme/site', 'site.test'),
    ).toHaveLength(1);
    const { api } = github();
    await publisherOf(db).syncIssues(api, report([]));
    expect(
      await graphOf(db).issues.history.issuesOf('acme/site', 'site.test'),
    ).toEqual([]);
  });
});

describe('closeUndeployed', () => {
  it('closes the issues of a site the repository no longer deploys, and keeps the others', async () => {
    const db = database();
    await open(db, 'seo-viewport', 12, 'sig', 'gone.test');
    await open(db, 'seo-links', 13, 'sig', 'gone.test');
    await open(db, 'seo-viewport', 14, 'sig', 'site.test');
    const { api, requests } = github();
    await publisherOf(db).closeUndeployed(api, {
      repo: 'acme/site',
      hosts: new Set(['site.test']),
      sha: 'abc1234def',
      source: null,
    });
    expect(
      requests
        .filter((r) => r.method === 'PATCH')
        .map((r) => r.path)
        .toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['/repos/acme/site/issues/12', '/repos/acme/site/issues/13']);
    expect(said(requests)[0]).toContain(
      'gone.test is no longer deployed from this repository',
    );
    const siteIssues = await services(db).issues.state.issuesOfHost(
      'acme/site',
      'site.test',
    );
    expect(siteIssues.get('seo-viewport')?.state).toBe('open');
    const goneIssues = await services(db).issues.state.issuesOfHost(
      'acme/site',
      'gone.test',
    );
    expect(goneIssues.get('seo-links')?.state).toBe('fixed');
  });

  it('closes every issue, saying checks were turned off, when the reason is disabled', async () => {
    const db = database();
    await open(db, 'seo-viewport', 12, 'sig', 'a.test');
    await open(db, 'seo-links', 13, 'sig', 'b.test');
    const { api, requests } = github();
    await publisherOf(db).closeUndeployed(api, {
      repo: 'acme/site',
      hosts: new Set(),
      sha: null,
      source: null,
      reason: 'disabled',
    });
    expect(
      requests
        .filter((r) => r.method === 'PATCH')
        .map((r) => r.path)
        .toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['/repos/acme/site/issues/12', '/repos/acme/site/issues/13']);
    expect(said(requests)).toHaveLength(2);
    expect(said(requests)[0]).toContain('turned off in Plumbline');
    expect(
      await services(db).issues.state.openIssuesOf('acme/site'),
    ).toHaveLength(0);
  });

  it('does nothing when every site is still deployed', async () => {
    const db = database();
    await open(db, 'seo-viewport', 12);
    const { api, requests } = github();
    await publisherOf(db).closeUndeployed(api, {
      repo: 'acme/site',
      hosts: new Set(['site.test']),
      sha: null,
      source: null,
    });
    expect(requests).toEqual([]);
  });

  it('closes the issue of the old kind of a site that is no longer deployed', async () => {
    const { made, db } = withRaw();
    made.raw
      .prepare(
        "INSERT INTO suite_issues (repo, host, number, state, signature) VALUES ('acme/site', 'gone.test', 9, 'open', 's')",
      )
      .run();
    const { api, requests } = github();
    await publisherOf(db).closeUndeployed(api, {
      repo: 'acme/site',
      hosts: new Set(['site.test']),
      sha: null,
      source: null,
    });
    expect(requests[0]?.path).toBe('/repos/acme/site/issues/9');
    expect(
      await services(db).issues.state.legacyIssueOf('acme/site', 'gone.test'),
    ).toBeUndefined();
  });

  it('keeps going when one issue cannot be closed, and stops when GitHub refuses the app', async () => {
    const db = database();
    await open(db, 'seo-viewport', 12, 'sig', 'gone.test');
    await open(db, 'seo-links', 13, 'sig', 'gone.test');
    const failing = github({ 'PATCH /repos/acme/site/issues/12': 500 });
    await publisherOf(db).closeUndeployed(failing.api, {
      repo: 'acme/site',
      hosts: new Set(),
      sha: null,
      source: null,
    });
    expect(failing.requests.filter((r) => r.method === 'PATCH')).toHaveLength(
      2,
    );
    const refused = github({ 'PATCH /repos/acme/site/issues/12': 403 });
    await expect(
      publisherOf(db).closeUndeployed(refused.api, {
        repo: 'acme/site',
        hosts: new Set(),
        sha: null,
        source: null,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
