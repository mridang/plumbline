import { describe, expect, it } from '@jest/globals';
import { KEEP_DAYS } from '@/domain/modules/previews/model';
import { PreviewReportRepository } from '@/domain/modules/previews/repository';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

/** Matches uuid format. */
const UUID_FORMAT = /^[0-9a-f-]{36}$/u;

const report = (message = 'm') => ({
  repo: 'acme/site',
  sha: 'abc1234',
  url: 'https://pr-3.site.test/',
  findings: [
    { id: 'seo-viewport', severity: 'error' as const, message },
    { id: 'seo-links', severity: 'hint' as const, message: 'h' },
  ],
});

describe('savePreviewReport and getPreviewReport', () => {
  it('keeps a report under a random id with its counts', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    const id = await new PreviewReportRepository(db).savePreviewReport(
      report('boom'),
    );
    expect(id).toMatch(UUID_FORMAT);
    expect(
      await new PreviewReportRepository(db).getPreviewReport(id),
    ).toMatchObject({
      id,
      repo: 'acme/site',
      errors: 1,
      warnings: 0,
      hints: 1,
      findings: [
        expect.objectContaining({ message: 'boom' }),
        expect.anything(),
      ],
    });
  });

  it('gives each report its own id', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    expect(
      await new PreviewReportRepository(db).savePreviewReport(report()),
    ).not.toBe(
      await new PreviewReportRepository(db).savePreviewReport(report()),
    );
  });

  it('knows nothing of an id it did not give', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    expect(
      await new PreviewReportRepository(db).getPreviewReport('nope'),
    ).toBeUndefined();
  });

  it('removes reports older than the time they are kept, and no others', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    const start = new Date('2026-01-01T00:00:00.000Z');
    const old = await new PreviewReportRepository(db).savePreviewReport(
      report(),
      start,
    );
    const recent = await new PreviewReportRepository(db).savePreviewReport(
      report(),
      new Date(start.getTime() + (KEEP_DAYS - 1) * 86_400_000),
    );
    expect(
      await new PreviewReportRepository(db).getPreviewReport(old),
    ).toBeDefined();
    const later = await new PreviewReportRepository(db).savePreviewReport(
      report(),
      new Date(start.getTime() + (KEEP_DAYS + 1) * 86_400_000),
    );
    expect(
      await new PreviewReportRepository(db).getPreviewReport(old),
    ).toBeUndefined();
    expect(
      await new PreviewReportRepository(db).getPreviewReport(recent),
    ).toBeDefined();
    expect(
      await new PreviewReportRepository(db).getPreviewReport(later),
    ).toBeDefined();
  });
});
