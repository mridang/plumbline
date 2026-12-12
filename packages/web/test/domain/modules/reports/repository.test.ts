import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { KEEP_REPORTS } from '@/domain/modules/reports/model';
import {
  ReportRepository,
  RunRecords,
  RunRepository,
} from '@/domain/modules/reports/repository';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';
import { RUNS_KEPT } from '@/domain/modules/reports';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../helpers/db/sqlite-db';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../helpers/graph';
import type { RunToStore } from '@/domain/modules/reports';

afterEach(() => {
  jest.useRealTimers();
});

/** Make the clock read `iso`, so reports get the times a test needs. */
const clockAt = (iso: string) => {
  jest.useFakeTimers({ now: new Date(iso), doNotFake: ['queueMicrotask'] });
};

/** The time `n` minutes into 2026. */
const minute = (n: number) =>
  new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();

/** A database with every migration applied and nothing in it. */
const empty = () => sqliteDatabase(...APP_MIGRATIONS);

/** What a browser posts for one scan. */
const input = {
  url: 'https://example.com/',
  passed: 3,
  warned: 1,
  failed: 2,
  skipped: 0,
  outcomes: [{ id: 'hsts', status: 'passed', findings: [] }],
};

describe('saveReport', () => {
  it('answers the report it saved, with its outcomes', async () => {
    const { db } = empty();
    const report = await new ReportRepository(db).saveReport(1, 'd1', input);
    expect(report).toMatchObject({ ...input, domain_id: 'd1' });
  });

  it('saves the report so it can be read back', async () => {
    const { db } = empty();
    const report = await new ReportRepository(db).saveReport(1, 'd1', input);
    expect(
      await new ReportRepository(db).getReport(1, 'd1', report.id),
    ).toEqual(report);
  });

  it(`keeps only the newest ${KEEP_REPORTS} reports of a domain`, async () => {
    const { db } = empty();
    for (let n = 0; n <= KEEP_REPORTS; n += 1) {
      clockAt(minute(n));
      await new ReportRepository(db).saveReport(1, 'd1', input);
    }
    const kept = await new ReportRepository(db).listReports(1, 'd1', 100);
    expect(kept.map((r) => r.created_at).at(-1)).toBe(minute(1));
  });

  it('never drops the reports of another domain', async () => {
    const { db } = empty();
    clockAt(minute(0));
    const other = await new ReportRepository(db).saveReport(1, 'd2', input);
    for (let n = 1; n <= KEEP_REPORTS + 1; n += 1) {
      clockAt(minute(n));
      await new ReportRepository(db).saveReport(1, 'd1', input);
    }
    expect(
      await new ReportRepository(db).getReport(1, 'd2', other.id),
    ).toBeDefined();
  });
});

describe('listReports', () => {
  /** Three reports of d1 a minute apart, and one of someone else's. */
  async function three() {
    const made = empty();
    for (const n of [1, 2, 3]) {
      clockAt(minute(n));
      await new ReportRepository(made.db).saveReport(1, 'd1', input);
    }
    await new ReportRepository(made.db).saveReport(2, 'd1', input);
    return made;
  }

  it('lists the newest first, without outcomes', async () => {
    const { db } = await three();
    const found = await new ReportRepository(db).listReports(1, 'd1', 10);
    expect(found.map((r) => r.created_at)).toEqual([
      minute(3),
      minute(2),
      minute(1),
    ]);
  });

  it('leaves the outcomes out of a list', async () => {
    const { db } = await three();
    const [first] = await new ReportRepository(db).listReports(1, 'd1', 1);
    expect(first).not.toHaveProperty('outcomes');
  });

  it('stops at the limit', async () => {
    const { db } = await three();
    expect(await new ReportRepository(db).listReports(1, 'd1', 2)).toHaveLength(
      2,
    );
  });

  it('carries on after a cursor', async () => {
    const { db } = await three();
    const [, second] = await new ReportRepository(db).listReports(1, 'd1', 2);
    const rest = await new ReportRepository(db).listReports(1, 'd1', 10, {
      created_at: second!.created_at,
      id: second!.id,
    });
    expect(rest.map((r) => r.created_at)).toEqual([minute(1)]);
  });

  it('orders reports made at the same time by id', async () => {
    const { db } = empty();
    clockAt(minute(1));
    await new ReportRepository(db).saveReport(1, 'd1', input);
    await new ReportRepository(db).saveReport(1, 'd1', input);
    const [first, second] = await new ReportRepository(db).listReports(
      1,
      'd1',
      10,
    );
    const after = await new ReportRepository(db).listReports(1, 'd1', 10, {
      created_at: first!.created_at,
      id: first!.id,
    });
    expect(after.map((r) => r.id)).toEqual([second!.id]);
  });

  it('shows nobody else’s reports', async () => {
    const { db } = await three();
    expect(await new ReportRepository(db).listReports(3, 'd1', 10)).toEqual([]);
  });
});

describe('latestReport', () => {
  it('answers the newest report with its outcomes', async () => {
    const { db } = empty();
    clockAt(minute(1));
    await new ReportRepository(db).saveReport(1, 'd1', input);
    clockAt(minute(2));
    const newest = await new ReportRepository(db).saveReport(1, 'd1', input);
    expect(await new ReportRepository(db).latestReport(1, 'd1')).toEqual(
      newest,
    );
  });

  it('answers nothing for a domain with no reports', async () => {
    const { db } = empty();
    expect(
      await new ReportRepository(db).latestReport(1, 'd1'),
    ).toBeUndefined();
  });

  it('reads outcomes that are not a JSON list as none', async () => {
    const { db, raw } = empty();
    await new ReportRepository(db).saveReport(1, 'd1', input);
    raw.prepare("UPDATE reports SET outcomes = '{}'").run();
    const report = await new ReportRepository(db).latestReport(1, 'd1');
    expect(report?.outcomes).toEqual([]);
  });

  it('reads outcomes that are not JSON at all as none', async () => {
    const { db, raw } = empty();
    await new ReportRepository(db).saveReport(1, 'd1', input);
    raw.prepare("UPDATE reports SET outcomes = 'nope'").run();
    const report = await new ReportRepository(db).latestReport(1, 'd1');
    expect(report?.outcomes).toEqual([]);
  });
});

describe('getReport', () => {
  it('answers nothing for another person’s report', async () => {
    const { db } = empty();
    const report = await new ReportRepository(db).saveReport(1, 'd1', input);
    expect(
      await new ReportRepository(db).getReport(2, 'd1', report.id),
    ).toBeUndefined();
  });

  it('answers nothing for a report of another domain', async () => {
    const { db } = empty();
    const report = await new ReportRepository(db).saveReport(1, 'd1', input);
    expect(
      await new ReportRepository(db).getReport(1, 'd2', report.id),
    ).toBeUndefined();
  });
});

describe('deleteReportsOf', () => {
  it('removes every report of the domain', async () => {
    const { db } = empty();
    await new ReportRepository(db).saveReport(1, 'd1', input);
    await new ReportRepository(db).deleteReportsOf(1, 'd1');
    expect(await new ReportRepository(db).listReports(1, 'd1', 10)).toEqual([]);
  });

  it('leaves the reports of other domains', async () => {
    const { db } = empty();
    await new ReportRepository(db).saveReport(1, 'd2', input);
    await new ReportRepository(db).deleteReportsOf(1, 'd1');
    expect(
      await new ReportRepository(db).listReports(1, 'd2', 10),
    ).toHaveLength(1);
  });

  it('leaves other people’s reports of the same domain id', async () => {
    const { db } = empty();
    await new ReportRepository(db).saveReport(2, 'd1', input);
    await new ReportRepository(db).deleteReportsOf(1, 'd1');
    expect(
      await new ReportRepository(db).listReports(2, 'd1', 10),
    ).toHaveLength(1);
  });
});

const runRecords = new RunRecords();

/** Matches a suite id. */
const SUITE_ID = /^s\d+$/u;

const setup = async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  const db = createDatabase(made.d1);
  const { domain } = await graphOf(db).domains.repository.addDomain(
    1,
    'site.example.com',
    'acme/site',
  );
  return { db, domain, site: { domainId: domain.id, host: domain.host } };
};

const counts = { passed: 200, warned: 3, failed: 2, skipped: 1 };
const outcomes = JSON.stringify([
  { id: 'hsts', status: 'passed', findings: [] },
]);

const server = (at: string, extra: Partial<RunToStore> = {}) => ({
  userId: 1,
  host: 'site.example.com',
  repo: 'acme/site',
  sha: 'a'.repeat(40),
  status: 200,
  hash: 'h',
  findings: [],
  counts,
  outcomes,
  ...extra,
  at,
});

/** Record a server run made at `at`. */
const record = async (
  db: ReturnType<typeof createDatabase>,
  at: string,
  extra?: Partial<RunToStore>,
) => {
  const { at: when, ...run } = server(at, extra);
  await services(db).reports.history.recordRun(run, when);
};

/** Save a manual report and move its time to `at`. */
const manual = async (
  made: Awaited<ReturnType<typeof setup>>,
  at: string,
  sha: string | null = null,
) => {
  const report = await new ReportRepository(made.db).saveReport(
    1,
    made.domain.id,
    { url: 'https://site.example.com/', outcomes: [], ...counts },
    sha,
  );
  await made.db.$client
    .prepare('UPDATE reports SET created_at = ? WHERE id = ?')
    .bind(at, report.id)
    .run();
  return report.id;
};

describe('suiteRunId and suiteRunNumber', () => {
  it('write a server run as s and its number and read it back', () => {
    expect(runRecords.suiteRunId(12)).toBe('s12');
    expect(runRecords.suiteRunNumber('s12')).toBe(12);
  });

  it('read nothing from an id that is not one', () => {
    for (const id of ['', 's', 's0', 's01', 's1x', '12', 'S1', 's-1']) {
      expect(runRecords.suiteRunNumber(id)).toBeUndefined();
    }
  });
});

describe('listRuns', () => {
  it('lists manual and server runs together, newest first, with how each started', async () => {
    const made = await setup();
    await record(made.db, '2026-01-01T10:00:00.000Z', { kind: 'deployment' });
    const reportId = await manual(
      made,
      '2026-01-01T11:00:00.000Z',
      'b'.repeat(40),
    );
    await record(made.db, '2026-01-01T12:00:00.000Z', { kind: 'scheduled' });
    await record(made.db, '2026-01-01T13:00:00.000Z', { kind: 'config' });
    const runs = await new RunRepository(made.db).listRuns(1, made.site, 10);
    expect(runs.map((r) => [r.kind, r.ran_at.slice(11, 13)])).toEqual([
      ['config', '13'],
      ['scheduled', '12'],
      ['manual', '11'],
      ['deployment', '10'],
    ]);
    expect(runs[2]).toEqual({
      id: reportId,
      kind: 'manual',
      ran_at: '2026-01-01T11:00:00.000Z',
      sha: 'b'.repeat(40),
      ...counts,
      openable: true,
    });
    expect(runs[3]?.id).toMatch(SUITE_ID);
    expect(runs[3]).toMatchObject({ sha: 'a'.repeat(40), ...counts });
  });

  it('pages: each page starts after the last run of the one before, nothing twice or missed', async () => {
    const made = await setup();
    for (let hour = 10; hour < 15; hour += 1) {
      await record(made.db, `2026-01-01T${hour}:00:00.000Z`);
      await manual(made, `2026-01-01T${hour}:30:00.000Z`);
    }
    const seen: string[] = [];
    let after: { ran_at: string; id: string } | undefined;
    for (let pages = 0; pages < 10; pages += 1) {
      const items = await new RunRepository(made.db).listRuns(
        1,
        made.site,
        3,
        after,
      );
      seen.push(...items.map((r) => r.id));
      const last = items.at(-1);
      if (items.length < 3 || !last) {
        break;
      }
      after = { ran_at: last.ran_at, id: last.id };
    }
    const all = await new RunRepository(made.db).listRuns(1, made.site, 50);
    expect(all).toHaveLength(10);
    expect(seen).toEqual(all.map((r) => r.id));
    expect(new Set(seen).size).toBe(10);
  });

  it('says a run is not openable when it kept no outcomes, and null for a count it did not keep', async () => {
    const made = await setup();
    await record(made.db, '2026-01-01T10:00:00.000Z', {
      counts: null,
      outcomes: null,
    });
    const [run] = await new RunRepository(made.db).listRuns(1, made.site, 10);
    expect(run).toMatchObject({
      openable: false,
      passed: null,
      warned: null,
      failed: null,
      skipped: null,
    });
  });

  it('keeps one person’s runs, and another site’s, out of the list', async () => {
    const made = await setup();
    await record(made.db, '2026-01-01T10:00:00.000Z');
    await record(made.db, '2026-01-01T10:00:00.000Z', { userId: 2 });
    await record(made.db, '2026-01-01T10:00:00.000Z', { host: 'other.test' });
    expect(
      await new RunRepository(made.db).listRuns(1, made.site, 10),
    ).toHaveLength(1);
    expect(await new RunRepository(made.db).listRuns(3, made.site, 10)).toEqual(
      [],
    );
  });
});

describe('getRun', () => {
  it('reads a manual run and a server run with their outcomes', async () => {
    const made = await setup();
    const reportId = await manual(made, '2026-01-01T11:00:00.000Z');
    await record(made.db, '2026-01-01T12:00:00.000Z', { kind: 'scheduled' });
    const [newest] = await new RunRepository(made.db).listRuns(1, made.site, 1);
    const serverRun = await new RunRepository(made.db).getRun(
      1,
      made.site,
      newest?.id ?? '',
    );
    expect(serverRun).toMatchObject({
      kind: 'scheduled',
      url: 'https://site.example.com/',
      outcomes: [{ id: 'hsts', status: 'passed', findings: [] }],
    });
    const saved = await new RunRepository(made.db).getRun(
      1,
      made.site,
      reportId,
    );
    expect(saved).toMatchObject({ kind: 'manual', outcomes: [] });
  });

  it('finds nothing for a run of someone else, of another site, one without outcomes or one that is not there', async () => {
    const made = await setup();
    await record(made.db, '2026-01-01T10:00:00.000Z', { outcomes: null });
    const [run] = await new RunRepository(made.db).listRuns(1, made.site, 1);
    expect(
      await new RunRepository(made.db).getRun(1, made.site, run?.id ?? ''),
    ).toBeUndefined();
    await record(made.db, '2026-01-01T11:00:00.000Z');
    const [kept] = await new RunRepository(made.db).listRuns(1, made.site, 1);
    expect(
      await new RunRepository(made.db).getRun(2, made.site, kept?.id ?? ''),
    ).toBeUndefined();
    expect(
      await new RunRepository(made.db).getRun(
        1,
        { ...made.site, host: 'other.test' },
        kept?.id ?? '',
      ),
    ).toBeUndefined();
    expect(
      await new RunRepository(made.db).getRun(1, made.site, 's999'),
    ).toBeUndefined();
    expect(
      await new RunRepository(made.db).getRun(1, made.site, 'nope'),
    ).toBeUndefined();
  });
});

describe('lastManualRunAt', () => {
  it('is the time of the newest manual run, or nothing', async () => {
    const made = await setup();
    expect(
      await new RunRepository(made.db).lastManualRunAt(1, made.domain.id),
    ).toBeUndefined();
    await manual(made, '2026-01-01T11:00:00.000Z');
    await manual(made, '2026-01-01T13:00:00.000Z');
    await record(made.db, '2026-01-01T15:00:00.000Z');
    expect(
      await new RunRepository(made.db).lastManualRunAt(1, made.domain.id),
    ).toBe('2026-01-01T13:00:00.000Z');
    expect(
      await new RunRepository(made.db).lastManualRunAt(2, made.domain.id),
    ).toBeUndefined();
  });
});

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
