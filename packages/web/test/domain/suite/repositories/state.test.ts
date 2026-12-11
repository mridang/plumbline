import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { RUNS_KEPT, CLAIM_MS } from '@/domain/suite/repositories/state';
import { IssueHistoryRepository } from '@/domain/suite/repositories/issue-history';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../helpers/graph';

const database = () => createDatabase(sqliteD1(...APP_MIGRATIONS).d1);

const run = (host: string, message = 'x', userId = 1) => ({
  userId,
  host,
  repo: 'acme/site',
  sha: 'abc',
  status: 200,
  hash: 'h1',
  findings: [{ id: 'a', severity: 'warning' as const, message }],
});

describe('recordRun, the history columns and latestRuns', () => {
  it('stores how a run started, its counts and its outcomes, and does not read the outcomes back with the runs', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    const db = createDatabase(made.d1);
    await services(db).suite.state.recordRun({
      ...run('a.test'),
      kind: 'scheduled',
      counts: { passed: 1, warned: 2, failed: 3, skipped: 4 },
      outcomes: '[{"id":"x"}]',
    });
    expect(
      made.raw
        .prepare(
          'SELECT kind, passed, warned, failed, skipped, outcomes FROM suite_runs',
        )
        .get(),
    ).toEqual({
      kind: 'scheduled',
      passed: 1,
      warned: 2,
      failed: 3,
      skipped: 4,
      outcomes: '[{"id":"x"}]',
    });
    const runs = await services(db).suite.state.latestRuns(1, 'a.test');
    expect(runs[0]).not.toHaveProperty('outcomes');
  });

  it('stores a deployment with no counts or outcomes when none are given', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    await services(createDatabase(made.d1)).suite.state.recordRun(
      run('a.test'),
    );
    expect(
      made.raw.prepare('SELECT kind, passed, outcomes FROM suite_runs').get(),
    ).toEqual({ kind: 'deployment', passed: null, outcomes: null });
  });

  it('returns the newest runs first with their findings', async () => {
    const db = database();
    await services(db).suite.state.recordRun(run('a.test', 'first'));
    await services(db).suite.state.recordRun(run('a.test', 'second'));
    const runs = await services(db).suite.state.latestRuns(1, 'a.test');
    expect(runs.map((r) => r.findings[0]?.message)).toEqual([
      'second',
      'first',
    ]);
    expect(runs[0]).toMatchObject({
      repo: 'acme/site',
      sha: 'abc',
      status: 200,
    });
  });

  it("never returns another person's or another host's runs", async () => {
    const db = database();
    await services(db).suite.state.recordRun(run('a.test', 'mine'));
    await services(db).suite.state.recordRun(run('b.test', 'other host'));
    await services(db).suite.state.recordRun(run('a.test', 'other person', 2));
    const runs = await services(db).suite.state.latestRuns(1, 'a.test', 10);
    expect(runs.map((r) => r.findings[0]?.message)).toEqual(['mine']);
  });

  it('keeps only the newest runs of a host', async () => {
    const db = database();
    for (let index = 0; index < RUNS_KEPT + 3; index += 1) {
      await services(db).suite.state.recordRun(run('a.test', `run ${index}`));
    }
    await services(db).suite.state.recordRun(run('b.test', 'untouched'));
    const runs = await services(db).suite.state.latestRuns(1, 'a.test', 100);
    expect(runs).toHaveLength(RUNS_KEPT);
    expect(runs[0]?.findings[0]?.message).toBe(`run ${RUNS_KEPT + 2}`);
    expect(await services(db).suite.state.latestRuns(1, 'b.test')).toHaveLength(
      1,
    );
  });
});

describe('claimDelivery', () => {
  it('accepts a delivery once', async () => {
    const db = database();
    expect([
      await services(db).suite.state.claimDelivery('d1'),
      await services(db).suite.state.claimDelivery('d1'),
    ]).toEqual([true, false]);
    expect(await services(db).suite.state.claimDelivery('d2')).toBe(true);
  });

  it('forgets a delivery after a week', async () => {
    const db = database();
    const then = new Date('2026-01-01T00:00:00Z');
    await services(db).suite.state.claimDelivery('old', then);
    expect(
      await services(db).suite.state.claimDelivery(
        'old',
        new Date('2026-01-09T00:00:00Z'),
      ),
    ).toBe(true);
  });
});

describe('dueSites', () => {
  const cutoff = '2026-01-02T00:00:00.000Z';

  it('lists sites found through GitHub that were never checked or checked before the cutoff', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'never.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'old.test', 'acme/b');
    await graphOf(db).domains.repository.addDomain(1, 'fresh.test', 'acme/c');
    await services(db).suite.state.recordRun(
      run('old.test'),
      '2026-01-01T00:00:00.000Z',
    );
    await services(db).suite.state.recordRun(
      run('fresh.test'),
      '2026-01-03T00:00:00.000Z',
    );
    const due = await services(db).suite.state.dueSites(cutoff, 10);
    expect(due.map((site) => site.host)).toEqual(['never.test', 'old.test']);
  });

  it('judges a site by its latest run, not an older one', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await services(db).suite.state.recordRun(
      run('a.test'),
      '2026-01-01T00:00:00.000Z',
    );
    await services(db).suite.state.recordRun(
      run('a.test'),
      '2026-01-03T00:00:00.000Z',
    );
    expect(await services(db).suite.state.dueSites(cutoff, 10)).toEqual([]);
  });

  it('leaves out the sites of a repository whose checks are off', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await services(db).github.disabled.disableRepo(1, 'acme/a');
    const due = await services(db).suite.state.dueSites(cutoff, 10);
    expect(due.map((s) => s.host)).toEqual(['b.test']);
    await services(db).github.disabled.enableRepo('acme/a');
    expect(await services(db).suite.state.dueSites(cutoff, 10)).toHaveLength(2);
  });

  it('leaves out the sites of a repository whose file turns checks off, until it does not', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await services(db).github.disabled.disableRepoByFile('acme/a');
    const due = await services(db).suite.state.dueSites(cutoff, 10);
    expect(due.map((s) => s.host)).toEqual(['b.test']);
    await services(db).github.disabled.enableRepoByFile('acme/a');
    expect(await services(db).suite.state.dueSites(cutoff, 10)).toHaveLength(2);
  });

  it('leaves out sites added by hand', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'by-hand.test');
    expect(await services(db).suite.state.dueSites(cutoff, 10)).toEqual([]);
  });

  it('keeps one site of two people apart and stops at the limit', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(2, 'a.test', 'beta/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await services(db).suite.state.recordRun(
      run('a.test', 'x', 1),
      '2026-01-03T00:00:00.000Z',
    );
    const due = await services(db).suite.state.dueSites(cutoff, 2);
    expect(due.map((site) => `${site.user_id}:${site.host}`)).toEqual([
      '2:a.test',
      '1:b.test',
    ]);
  });
});

describe('the fingerprint of the rules of a run', () => {
  it('is stored with the run, and is null for a run that gave none', async () => {
    const db = database();
    await services(db).suite.state.recordRun({
      ...run('a.test'),
      rules: 'abc123',
    });
    await services(db).suite.state.recordRun(run('b.test'));
    const aRuns = await services(db).suite.state.latestRuns(1, 'a.test');
    expect(aRuns[0]?.rules).toBe('abc123');
    const bRuns = await services(db).suite.state.latestRuns(1, 'b.test');
    expect(bRuns[0]?.rules).toBeNull();
  });
});

const SITE = 'acme/site';
const A = 'a.test';

const issue = (
  number: number,
  state: 'open' | 'fixed' | 'dismissed',
  signature = 's',
  reopens = 0,
) => ({ number, state, signature, reopens });

describe('the issue of a check: issueOf and saveIssue', () => {
  it('know nothing of a check that has no issue', async () => {
    expect(
      await services(database()).suite.state.issueOf(SITE, A, 'seo-viewport'),
    ).toBeUndefined();
  });

  it('remember the issue of a check of a host, with its state, signature and reopens', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(7, 'open', 'abc', 2),
    );
    expect(
      await services(db).suite.state.issueOf(SITE, A, 'seo-viewport'),
    ).toEqual(issue(7, 'open', 'abc', 2));
  });

  it('keep an issue for each check of a host, and the same check of two hosts apart (a monorepo)', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(1, 'open'),
    );
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-links',
      issue(2, 'open'),
    );
    await services(db).suite.state.saveIssue(
      SITE,
      'b.test',
      'seo-viewport',
      issue(3, 'open'),
    );
    await services(db).suite.state.saveIssue(
      'acme/other',
      A,
      'seo-viewport',
      issue(4, 'fixed'),
    );
    const viewport = await services(db).suite.state.issueOf(
      SITE,
      A,
      'seo-viewport',
    );
    expect(viewport?.number).toBe(1);
    const links = await services(db).suite.state.issueOf(SITE, A, 'seo-links');
    expect(links?.number).toBe(2);
    const hostViewport = await services(db).suite.state.issueOf(
      SITE,
      'b.test',
      'seo-viewport',
    );
    expect(hostViewport?.number).toBe(3);
    const otherRepo = await services(db).suite.state.issueOf(
      'acme/other',
      A,
      'seo-viewport',
    );
    expect(otherRepo?.number).toBe(4);
    const ofHost = await services(db).suite.state.issuesOfHost(SITE, A);
    expect(
      [...ofHost.keys()].toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['seo-links', 'seo-viewport']);
  });
});

describe('the issue of a check: replacing, listing, finding and forgetting', () => {
  it('replace the issue of a check when it gets another, and record each in the history', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(7, 'open'),
    );
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(7, 'fixed'),
    );
    const fixed = await services(db).suite.state.issueOf(
      SITE,
      A,
      'seo-viewport',
    );
    expect(fixed?.state).toBe('fixed');
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(9, 'dismissed'),
    );
    expect(
      await services(db).suite.state.issueOf(SITE, A, 'seo-viewport'),
    ).toEqual(issue(9, 'dismissed'));
    const history = await new IssueHistoryRepository(db).issuesOf(SITE, A);
    expect(
      history.map((index) => [index.number, index.state, index.checks]),
    ).toEqual(
      expect.arrayContaining([
        [7, 'fixed', ['seo-viewport']],
        [9, 'dismissed', ['seo-viewport']],
      ]),
    );
  });

  it('list the open issues of a repository with the host and check of each', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(
      SITE,
      'b.test',
      'seo-links',
      issue(2, 'open'),
    );
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(1, 'open'),
    );
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-links',
      issue(3, 'fixed'),
    );
    await services(db).suite.state.saveIssue(
      'acme/other',
      A,
      'seo-links',
      issue(4, 'open'),
    );
    const openIssues = await services(db).suite.state.openIssuesOf(SITE);
    expect(
      openIssues.map((index) => [index.host, index.check, index.number]),
    ).toEqual([
      [A, 'seo-viewport', 1],
      ['b.test', 'seo-links', 2],
    ]);
  });

  it('find an issue by its number in a repository, with the host and check it is about', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(1, 'open'),
    );
    await services(db).suite.state.saveIssue(
      'acme/other',
      'b.test',
      'seo-links',
      issue(1, 'open'),
    );
    expect(await services(db).suite.state.issueNumbered(SITE, 1)).toMatchObject(
      {
        host: A,
        check: 'seo-viewport',
      },
    );
    expect(
      await services(db).suite.state.issueNumbered('acme/other', 1),
    ).toMatchObject({
      host: 'b.test',
      check: 'seo-links',
    });
    expect(
      await services(db).suite.state.issueNumbered(SITE, 2),
    ).toBeUndefined();
  });

  it('forget one issue and keep the rest', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-viewport',
      issue(1, 'open'),
    );
    await services(db).suite.state.saveIssue(
      SITE,
      A,
      'seo-links',
      issue(2, 'open'),
    );
    await services(db).suite.state.forgetIssue(SITE, 1);
    expect(
      await services(db).suite.state.issueOf(SITE, A, 'seo-viewport'),
    ).toBeUndefined();
    expect(
      await services(db).suite.state.issueOf(SITE, A, 'seo-links'),
    ).toBeDefined();
  });

  it('read a state it does not know as open', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    const db = createDatabase(made.d1);
    made.raw
      .prepare(
        "INSERT INTO suite_check_issues (repo, host, check_id, number, state, signature) VALUES ('acme/site', 'a.test', 'x', 5, 'weird', '')",
      )
      .run();
    const found = await services(db).suite.state.issueOf(SITE, A, 'x');
    expect(found?.state).toBe('open');
  });
});

describe('claimNewIssue and releaseIssueClaim', () => {
  const then = new Date('2026-01-01T00:00:00.000Z');
  const CHECK = 'seo-viewport';

  it('gives the right to open an issue to one claimant only', async () => {
    const db = database();
    expect([
      await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then),
      await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then),
    ]).toEqual([true, false]);
    const claimed = await services(db).suite.state.issueOf(SITE, A, CHECK);
    expect(claimed?.state).toBe('opening');
  });

  it('does not claim for a check that already has an issue', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(SITE, A, CHECK, {
      number: 1,
      state: 'open',
      signature: 's',
      reopens: 0,
    });
    expect(
      await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then),
    ).toBe(false);
    const existing = await services(db).suite.state.issueOf(SITE, A, CHECK);
    expect(existing?.number).toBe(1);
  });

  it('keeps checks, hosts and repositories apart', async () => {
    const db = database();
    expect(
      await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then),
    ).toBe(true);
    expect(
      await services(db).suite.state.claimNewIssue(SITE, A, 'seo-links', then),
    ).toBe(true);
    expect(
      await services(db).suite.state.claimNewIssue(SITE, 'b.test', CHECK, then),
    ).toBe(true);
    expect(
      await services(db).suite.state.claimNewIssue(
        'acme/other',
        A,
        CHECK,
        then,
      ),
    ).toBe(true);
  });

  it('holds until CLAIM_MS has passed and is taken over from then on', async () => {
    const db = database();
    await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then);
    expect(
      await services(db).suite.state.claimNewIssue(
        SITE,
        A,
        CHECK,
        new Date(then.getTime() + CLAIM_MS - 1),
      ),
    ).toBe(false);
    expect(
      await services(db).suite.state.claimNewIssue(
        SITE,
        A,
        CHECK,
        new Date(then.getTime() + CLAIM_MS),
      ),
    ).toBe(true);
  });

  it('can be given up, and then it can be claimed again', async () => {
    const db = database();
    await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then);
    await services(db).suite.state.releaseIssueClaim(SITE, A, CHECK);
    expect(
      await services(db).suite.state.issueOf(SITE, A, CHECK),
    ).toBeUndefined();
    expect(
      await services(db).suite.state.claimNewIssue(SITE, A, CHECK, then),
    ).toBe(true);
  });

  it('never gives up a real issue', async () => {
    const db = database();
    await services(db).suite.state.saveIssue(SITE, A, CHECK, {
      number: 3,
      state: 'open',
      signature: 's',
      reopens: 0,
    });
    await services(db).suite.state.releaseIssueClaim(SITE, A, CHECK);
    const kept = await services(db).suite.state.issueOf(SITE, A, CHECK);
    expect(kept?.number).toBe(3);
  });
});

describe('the issues of the old kind, one for each host', () => {
  /** A database holding an issue of the old kind, as migration 0016 left it. */
  function withLegacy() {
    const made = sqliteD1(...APP_MIGRATIONS);
    const db = createDatabase(made.d1);
    made.raw
      .prepare(
        "INSERT INTO suite_issues (repo, host, number, state, signature) VALUES ('acme/site', 'a.test', 12, 'open', 'sig'), ('acme/site', 'b.test', 13, 'dismissed', 'sig'), ('acme/other', 'a.test', 14, 'open', 'sig')",
      )
      .run();
    made.raw
      .prepare(
        "INSERT INTO suite_issue_history (repo, host, number, state, opened_at, checks) VALUES ('acme/site', 'a.test', 12, 'open', '2026-01-01T00:00:00.000Z', '[\"x\",\"y\"]')",
      )
      .run();
    return { made, db };
  }

  it('are found by host and by repository', async () => {
    const { db } = withLegacy();
    expect(await services(db).suite.state.legacyIssueOf(SITE, A)).toEqual({
      number: 12,
      state: 'open',
    });
    expect(
      await services(db).suite.state.legacyIssueOf(SITE, 'c.test'),
    ).toBeUndefined();
    const legacy = await services(db).suite.state.legacyIssuesOf(SITE);
    expect(legacy.map((index) => [index.host, index.number])).toEqual([
      [A, 12],
      ['b.test', 13],
    ]);
  });

  it('are retired: forgotten, and left out of the history list', async () => {
    const { db } = withLegacy();
    expect(await new IssueHistoryRepository(db).issuesOf(SITE, A)).toHaveLength(
      1,
    );
    await services(db).suite.state.retireLegacyIssue(SITE, A, 12);
    expect(
      await services(db).suite.state.legacyIssueOf(SITE, A),
    ).toBeUndefined();
    expect(
      await services(db).suite.state.legacyIssueOf('acme/other', A),
    ).toBeDefined();
    expect(await new IssueHistoryRepository(db).issuesOf(SITE, A)).toEqual([]);
  });

  it('are forgotten when GitHub says the issue was deleted', async () => {
    const { db } = withLegacy();
    await services(db).suite.state.forgetIssue(SITE, 12);
    expect(
      await services(db).suite.state.legacyIssueOf(SITE, A),
    ).toBeUndefined();
  });
});
