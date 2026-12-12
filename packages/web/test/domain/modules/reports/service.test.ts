import { describe, expect, it } from '@jest/globals';

import { CheckCatalogue } from '@/domain/modules/checks';
import { testServices } from '../../../helpers/graph';
import type { Report } from '@/domain/modules/reports';

const checkCatalogue = new CheckCatalogue();

const resources = testServices().reports;

const HOST = 'example.com';

/** A finding as a browser sends it. */
const finding = {
  resource: 'https://example.com/',
  message: 'Missing header',
  level: 'error',
};

/** A well-formed body with the given changes. */
const body = (extra: Record<string, unknown> = {}) => ({
  url: 'https://example.com/',
  outcomes: [
    { id: 'accept-ch', status: 'passed', findings: [] },
    { id: 'accept-patch', status: 'failed', findings: [finding] },
  ],
  ...extra,
});

describe('reportResource', () => {
  const report: Report = {
    id: '00000000-0000-4000-8000-000000000002',
    domain_id: '00000000-0000-4000-8000-000000000001',
    url: 'https://example.com/',
    passed: 1,
    warned: 0,
    failed: 0,
    skipped: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    outcomes: [
      { id: 'accept-ch', status: 'passed', findings: [] },
      { id: 'gone-check', status: 'passed', findings: [] },
      'garbage',
    ],
  };

  it('names each outcome after its check and drops what cannot be read', () => {
    expect(resources.reportResource(report).outcomes).toEqual([
      {
        id: 'accept-ch',
        status: 'passed',
        findings: [],
        name: checkCatalogue.findCheck('accept-ch')?.name,
      },
    ]);
  });

  it('keeps the summary as it is', () => {
    expect(resources.reportResource(report)).toMatchObject({
      id: report.id,
      domain_id: report.domain_id,
      url: report.url,
      passed: 1,
      warned: 0,
      failed: 0,
      skipped: 0,
      created_at: report.created_at,
    });
  });
});

describe('isReportId', () => {
  it('takes a UUID', () => {
    expect(resources.isReportId('00000000-0000-4000-8000-000000000002')).toBe(
      true,
    );
  });

  it('refuses anything else', () => {
    expect(resources.isReportId('latest')).toBe(false);
  });
});

describe('isRunId', () => {
  const REPORT = '00000000-0000-4000-8000-0000000000aa';

  it('takes a report’s UUID and a server run’s s and number, and nothing else', () => {
    expect(resources.isRunId(REPORT)).toBe(true);
    expect(resources.isRunId('s42')).toBe(true);
    for (const id of ['', 's', 's0', '42', 'report', `${REPORT}x`]) {
      expect(resources.isRunId(id)).toBe(false);
    }
  });
});

describe('listReports', () => {
  it('pages a domain’s reports, newest first, with where the next page starts', async () => {
    const graph = testServices();
    const { domain } = await graph.domains.repository.addDomain(
      1,
      'example.com',
    );
    for (const url of ['https://example.com/a', 'https://example.com/b']) {
      const input = graph.intake.parseReportInput(body({ url }), HOST);
      if (!input.ok) {
        throw new Error('the report should be valid');
      }
      await graph.reports.records.saveReport(1, domain.id, input.value, null);
    }
    const page = await graph.reports.listReports(1, domain.id, 1);
    expect(page.items).toHaveLength(1);
    expect(page.next).toBeDefined();
    const rest = await graph.reports.listReports(1, domain.id, 5, page.next);
    expect(rest.items.length + page.items.length).toBe(2);
  });
});

describe('submitReport', () => {
  it('refuses a report that is not valid with a 400', async () => {
    const graph = testServices();
    const { domain } = await graph.domains.repository.addDomain(
      1,
      'example.com',
    );
    await expect(
      graph.reports.submitReport(1, domain, { url: 'nope' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('keeps a valid report, and refuses a second run by hand within five minutes with a 429', async () => {
    const graph = testServices();
    const { domain } = await graph.domains.repository.addDomain(
      1,
      'example.com',
    );
    const saved = await graph.reports.submitReport(1, domain, body());
    expect(saved.domain_id).toBe(domain.id);
    await expect(
      graph.reports.submitReport(1, domain, body()),
    ).rejects.toMatchObject({ status: 429 });
  });
});

describe('listRuns and getRun', () => {
  it('lists no runs for a fresh domain and finds none by an id that cannot be a run', async () => {
    const graph = testServices();
    const { domain } = await graph.domains.repository.addDomain(
      1,
      'example.com',
    );
    expect(await graph.reports.listRuns(1, domain, 10)).toEqual({ items: [] });
    expect(await graph.reports.getRun(1, domain, 'nope')).toBeUndefined();
  });
});
