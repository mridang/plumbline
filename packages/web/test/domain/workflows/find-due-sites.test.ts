import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { graphOf } from '../../helpers/graph';

const database = () => createDatabase(sqliteD1(...APP_MIGRATIONS).d1);

describe('FindDueSites', () => {
  const cutoff = '2026-01-02T00:00:00.000Z';

  it('lists sites found through GitHub that were never checked or checked before the cutoff', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'never.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'old.test', 'acme/b');
    await graphOf(db).domains.repository.addDomain(1, 'fresh.test', 'acme/c');
    await graphOf(db).domains.repository.markCheckedAt(
      1,
      'old.test',
      '2026-01-01T00:00:00.000Z',
    );
    await graphOf(db).domains.repository.markCheckedAt(
      1,
      'fresh.test',
      '2026-01-03T00:00:00.000Z',
    );
    const due = await services(db).findDueSites.of(cutoff, 10);
    expect(due.map((site) => site.host)).toEqual(['never.test', 'old.test']);
  });

  it('judges a site by its latest run, not an older one', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.markCheckedAt(
      1,
      'a.test',
      '2026-01-01T00:00:00.000Z',
    );
    await graphOf(db).domains.repository.markCheckedAt(
      1,
      'a.test',
      '2026-01-03T00:00:00.000Z',
    );
    expect(await services(db).findDueSites.of(cutoff, 10)).toEqual([]);
  });

  it('leaves out the sites of a repository whose checks are off', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await services(db).repositories.disabled.disableRepo(1, 'acme/a');
    const due = await services(db).findDueSites.of(cutoff, 10);
    expect(due.map((s) => s.host)).toEqual(['b.test']);
    await services(db).repositories.disabled.enableRepo('acme/a');
    expect(await services(db).findDueSites.of(cutoff, 10)).toHaveLength(2);
  });

  it('leaves out the sites of a repository whose file turns checks off, until it does not', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await services(db).repositories.disabled.disableRepoByFile('acme/a');
    const due = await services(db).findDueSites.of(cutoff, 10);
    expect(due.map((s) => s.host)).toEqual(['b.test']);
    await services(db).repositories.disabled.enableRepoByFile('acme/a');
    expect(await services(db).findDueSites.of(cutoff, 10)).toHaveLength(2);
  });

  it('leaves out sites added by hand', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'by-hand.test');
    expect(await services(db).findDueSites.of(cutoff, 10)).toEqual([]);
  });

  it('keeps one site of two people apart and stops at the limit', async () => {
    const db = database();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(2, 'a.test', 'beta/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await graphOf(db).domains.repository.markCheckedAt(
      1,
      'a.test',
      '2026-01-03T00:00:00.000Z',
    );
    const due = await services(db).findDueSites.of(cutoff, 2);
    expect(due.map((site) => `${site.user_id}:${site.host}`)).toEqual([
      '2:a.test',
      '1:b.test',
    ]);
  });
});
