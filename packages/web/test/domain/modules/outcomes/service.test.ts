import { describe, expect, it } from '@jest/globals';
import { CHECKS } from '@/domain/modules/checks';
import { CheckResults, SuiteRunBuilder } from '@/domain/modules/outcomes';
import { testServices } from '../../../helpers/graph';
import type { SuiteRun } from '@/domain/modules/outcomes';
import type { ScanOutcome, ScanResult } from '@/domain/modules/scans';

const REPORT_RESOURCES = testServices().intake;

const builder = new SuiteRunBuilder(REPORT_RESOURCES, new CheckResults());

const outcome = (
  id: string,
  status: ScanOutcome['status'],
  messages: string[] = [],
): ScanOutcome => ({
  id,
  status,
  findings: messages.map((message) => ({ level: 'warning', message })),
});

const scan = (...outcomes: ScanOutcome[]): ScanResult => ({
  finalUrl: 'https://x.test/',
  status: 200,
  outcomes,
  raw: outcomes,
});

describe('sha256Hex', () => {
  it('is the SHA-256 of the text in hex', async () => {
    expect(await builder.sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('keptOutcomes', () => {
  it('is the outcomes as a saved report holds them', () => {
    const kept = builder.keptOutcomes({
      ...scan(),
      raw: [
        {
          id: 'seo-links',
          status: 'warned',
          findings: [
            {
              resource: 'https://x.test/',
              level: 'warning',
              message: 'Broken link.',
            },
          ],
          name: 'ignored',
        },
      ],
    });
    expect(JSON.parse(kept ?? 'null')).toEqual([
      {
        id: 'seo-links',
        status: 'warned',
        findings: [
          {
            resource: 'https://x.test/',
            level: 'warning',
            message: 'Broken link.',
          },
        ],
      },
    ]);
  });

  it('is null for outcomes that are not a valid report, or too large to keep', () => {
    expect(
      builder.keptOutcomes(scan(outcome('not-a-check', 'passed'))),
    ).toBeNull();
    expect(builder.keptOutcomes(scan())).toBeNull();
    expect(builder.keptOutcomes({ ...scan(), raw: ['nope'] })).toBeNull();
    const heavy = CHECKS.slice(0, 10).map((check) => ({
      id: check.id,
      status: 'warned' as const,
      findings: Array.from({ length: 50 }, () => ({
        resource: 'https://x.test/',
        level: 'warning' as const,
        message: 'x'.repeat(1990),
      })),
    }));
    expect(builder.keptOutcomes({ ...scan(), raw: heavy })).toBeNull();
  });
});

describe('suiteRunOf', () => {
  it('counts the checks that ended each way and keeps the outcomes to open the run', async () => {
    const run = await builder.suiteRunOf(
      scan(
        outcome('seo-links', 'warned', ['x']),
        outcome('seo-viewport', 'passed'),
        outcome('seo-h1-missing', 'failed', ['y']),
        outcome('agent-webmcp', 'skipped'),
      ),
    );
    expect(run.counts).toEqual({ passed: 1, warned: 1, failed: 1, skipped: 1 });
    expect(JSON.parse(run.outcomes ?? 'null')).toHaveLength(4);
  });

  it('carries the address, status, the checks that ran and the ones that did not', async () => {
    const run = await builder.suiteRunOf(
      scan(
        outcome('seo-links', 'warned', ['Broken link.']),
        outcome('agent-webmcp', 'skipped'),
      ),
    );
    expect(run).toMatchObject({
      url: 'https://x.test/',
      status: 200,
      checks: [
        {
          id: 'seo-links',
          findings: [{ severity: 'warning', message: 'Broken link.' }],
        },
      ],
      skipped: ['agent-webmcp'],
    });
  });

  it('hashes what was found the same whatever order the checks finished in', async () => {
    const a = outcome('a', 'warned', ['x']);
    const b = outcome('b', 'passed');
    const forward = await builder.suiteRunOf(scan(a, b));
    const backward = await builder.suiteRunOf(scan(b, a));
    expect(forward.hash).toBe(backward.hash);
  });

  it('hashes differently when a finding or the status differs', async () => {
    const baseRun = await builder.suiteRunOf(
      scan(outcome('a', 'warned', ['x'])),
    );
    const base = baseRun.hash;
    const changedRun = await builder.suiteRunOf(
      scan(outcome('a', 'warned', ['y'])),
    );
    expect(changedRun.hash).not.toBe(base);
    const statusRun = await builder.suiteRunOf({
      ...scan(outcome('a', 'warned', ['x'])),
      status: 500,
    });
    expect(statusRun.hash).not.toBe(base);
  });

  it('refuses a scan where every check was skipped, which found nothing out', async () => {
    await expect(
      builder.suiteRunOf(
        scan(outcome('a', 'skipped'), outcome('b', 'skipped')),
      ),
    ).rejects.toThrow('ran no checks');
    await expect(builder.suiteRunOf(scan())).rejects.toThrow('ran no checks');
  });
});

describe('countsOf', () => {
  it('counts how many of the checks ended each way', () => {
    expect(
      builder.countsOf([
        { id: 'a', status: 'passed' },
        { id: 'b', status: 'passed' },
        { id: 'c', status: 'failed' },
        { id: 'd', status: 'skipped' },
      ]),
    ).toEqual({ passed: 2, warned: 0, failed: 1, skipped: 1 });
  });
});

describe('restrictRun', () => {
  const made = async () =>
    builder.suiteRunOf(
      scan(
        outcome('seo-links', 'warned', ['x']),
        outcome('seo-viewport', 'passed'),
        outcome('seo-h1-missing', 'failed', ['y']),
      ),
    );

  it('keeps the outcome and count of the enabled checks only', async () => {
    const run = builder.restrictRun(
      await made(),
      new Set(['seo-links', 'seo-viewport']),
    );
    expect(run.counts).toEqual({ passed: 1, warned: 1, failed: 0, skipped: 0 });
    expect(
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
      (JSON.parse(run.outcomes ?? '[]') as { id: string }[]).map((o) => o.id),
    ).toEqual(['seo-links', 'seo-viewport']);
    expect(run.statuses).toHaveLength(2);
  });

  it('keeps the findings and hash, which the rules filter elsewhere', async () => {
    const before = await made();
    const run = builder.restrictRun(before, new Set(['seo-links']));
    expect(run.hash).toBe(before.hash);
    expect(run.checks).toEqual(before.checks);
  });

  it('keeps a run that is too large to hold outcomes without them, and counts it', async () => {
    const before = { ...(await made()), outcomes: null };
    const run = builder.restrictRun(before, new Set(['seo-links']));
    expect(run.outcomes).toBeNull();
    expect(run.counts).toEqual({ passed: 0, warned: 1, failed: 0, skipped: 0 });
  });

  it('returns a run without statuses as it is', async () => {
    const { statuses, ...rest } = await made();
    expect(statuses).toHaveLength(3);
    const bare: SuiteRun = rest;
    expect(builder.restrictRun(bare, new Set())).toBe(bare);
  });

  it('leaves outcomes it cannot read as they were', async () => {
    const before = { ...(await made()), outcomes: 'not json' };
    expect(builder.restrictRun(before, new Set(['seo-links'])).outcomes).toBe(
      'not json',
    );
  });
});

const results = new CheckResults();
const checksOf = results.checksOf.bind(results);
const skippedOf = results.skippedOf.bind(results);

const ranOutcome = (
  id: string,
  status: ScanOutcome['status'],
  findings: ScanOutcome['findings'] = [],
): ScanOutcome => ({ id, status, findings });

describe('checksOf', () => {
  it('turns the outcome of each check that ran into a result named by the check', () => {
    expect(
      checksOf([
        ranOutcome('seo-viewport', 'failed', [
          { level: 'error', message: 'No viewport.' },
        ]),
        ranOutcome('seo-links', 'passed'),
        ranOutcome('seo-http-status', 'warned', [
          { level: 'warning', message: 'Slow.' },
        ]),
      ]),
    ).toEqual([
      {
        id: 'seo-viewport',
        findings: [{ severity: 'error', message: 'No viewport.' }],
      },
      { id: 'seo-links', findings: [] },
      {
        id: 'seo-http-status',
        findings: [{ severity: 'warning', message: 'Slow.' }],
      },
    ]);
  });

  it('reads an informational note as a hint', () => {
    expect(
      checksOf([
        ranOutcome('hsts', 'passed', [
          { level: 'information', message: 'Note.' },
        ]),
      ])[0]?.findings,
    ).toEqual([{ severity: 'hint', message: 'Note.' }]);
  });

  it('leaves out a check that was skipped: it found nothing and says nothing about the site', () => {
    expect(
      checksOf([
        ranOutcome('agent-webmcp', 'skipped'),
        ranOutcome('seo-links', 'passed'),
      ]).map((check) => check.id),
    ).toEqual(['seo-links']);
  });
});

describe('skippedOf', () => {
  it('lists the checks that could not run', () => {
    expect(
      skippedOf([
        ranOutcome('agent-webmcp', 'skipped'),
        ranOutcome('seo-links', 'passed'),
        ranOutcome('mail-ns-rpki-valid', 'skipped'),
      ]),
    ).toEqual(['agent-webmcp', 'mail-ns-rpki-valid']);
  });
});
