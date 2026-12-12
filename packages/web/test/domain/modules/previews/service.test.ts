import { describe, expect, it } from '@jest/globals';
import { PreviewReportRepository } from '@/domain/modules/previews/repository';
import { PreviewsService } from '@/domain/modules/previews/service';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

/** Matches uuid format. */
const UUID_FORMAT = /^[0-9a-f-]{36}$/u;

const report = (message = 'm') => ({
  repo: 'acme/site',
  sha: 'abc1234',
  url: 'https://pr-3.site.test/',
  findings: [{ id: 'seo-viewport', severity: 'error' as const, message }],
});

describe('PreviewsService', () => {
  it('reads back a report it saved', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    const service = new PreviewsService(new PreviewReportRepository(db));
    const id = await service.savePreviewReport(report('boom'));
    expect(id).toMatch(UUID_FORMAT);
    expect(await service.getPreviewReport(id)).toMatchObject({
      id,
      repo: 'acme/site',
      errors: 1,
      findings: [expect.objectContaining({ message: 'boom' })],
    });
  });

  it('answers undefined for an id it did not give', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    const service = new PreviewsService(new PreviewReportRepository(db));
    expect(await service.getPreviewReport('nope')).toBeUndefined();
  });
});
