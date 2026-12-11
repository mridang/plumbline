import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { RUNS_KEPT } from '@/domain/modules/reports';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteD1 } from '../../../../helpers/db/sqlite-d1';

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
    await services(db).reports.history.recordRun({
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
    const runs = await services(db).reports.history.latestRuns(1, 'a.test');
    expect(runs[0]).not.toHaveProperty('outcomes');
  });

  it('stores a deployment with no counts or outcomes when none are given', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    await services(createDatabase(made.d1)).reports.history.recordRun(
      run('a.test'),
    );
    expect(
      made.raw.prepare('SELECT kind, passed, outcomes FROM suite_runs').get(),
    ).toEqual({ kind: 'deployment', passed: null, outcomes: null });
  });

  it('returns the newest runs first with their findings', async () => {
    const db = database();
    await services(db).reports.history.recordRun(run('a.test', 'first'));
    await services(db).reports.history.recordRun(run('a.test', 'second'));
    const runs = await services(db).reports.history.latestRuns(1, 'a.test');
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
    await services(db).reports.history.recordRun(run('a.test', 'mine'));
    await services(db).reports.history.recordRun(run('b.test', 'other host'));
    await services(db).reports.history.recordRun(
      run('a.test', 'other person', 2),
    );
    const runs = await services(db).reports.history.latestRuns(1, 'a.test', 10);
    expect(runs.map((r) => r.findings[0]?.message)).toEqual(['mine']);
  });

  it('keeps only the newest runs of a host', async () => {
    const db = database();
    for (let index = 0; index < RUNS_KEPT + 3; index += 1) {
      await services(db).reports.history.recordRun(
        run('a.test', `run ${index}`),
      );
    }
    await services(db).reports.history.recordRun(run('b.test', 'untouched'));
    const runs = await services(db).reports.history.latestRuns(
      1,
      'a.test',
      100,
    );
    expect(runs).toHaveLength(RUNS_KEPT);
    expect(runs[0]?.findings[0]?.message).toBe(`run ${RUNS_KEPT + 2}`);
    expect(
      await services(db).reports.history.latestRuns(1, 'b.test'),
    ).toHaveLength(1);
  });
});

describe('the fingerprint of the rules of a run', () => {
  it('is stored with the run, and is null for a run that gave none', async () => {
    const db = database();
    await services(db).reports.history.recordRun({
      ...run('a.test'),
      rules: 'abc123',
    });
    await services(db).reports.history.recordRun(run('b.test'));
    const aRuns = await services(db).reports.history.latestRuns(1, 'a.test');
    expect(aRuns[0]?.rules).toBe('abc123');
    const bRuns = await services(db).reports.history.latestRuns(1, 'b.test');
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
