import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { ACCESS_TTL_MS } from '@/domain/modules/repositories';

import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteDatabase } from '../../helpers/db/sqlite-db';
import { graphOf } from '../../helpers/graph';

const empty = () => sqliteDatabase(...APP_MIGRATIONS).db;

describe('FindVisibleRepo', () => {
  it('is true for a repository with a site the person added, or one GitHub let them see', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(
      1,
      'mine.example.com',
      'o/mine',
    );
    await graphOf(db).domains.repository.addDomain(
      2,
      'shared.example.com',
      'o/shared',
    );
    await graphOf(db).repositories.access.replaceAccess(1, ['o/shared']);
    expect(await services(db).findVisibleRepo.canSee(1, 'o/mine')).toBe(true);
    expect(await services(db).findVisibleRepo.canSee(1, 'o/shared')).toBe(true);
  });

  it("is false for another person's repository, one that does not exist, and access that has lapsed", async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(
      2,
      'other.example.com',
      'o/other',
    );
    await graphOf(db).domains.repository.addDomain(
      2,
      'old.example.com',
      'o/old',
    );
    await graphOf(db).repositories.access.replaceAccess(
      1,
      ['o/old'],
      '2026-01-01T00:00:00.000Z',
    );
    const later = Date.parse('2026-01-01T00:00:00.000Z') + ACCESS_TTL_MS + 1;
    expect(await services(db).findVisibleRepo.canSee(1, 'o/other', later)).toBe(
      false,
    );
    expect(
      await services(db).findVisibleRepo.canSee(1, 'o/nothing', later),
    ).toBe(false);
    expect(await services(db).findVisibleRepo.canSee(1, 'o/old', later)).toBe(
      false,
    );
  });
});
