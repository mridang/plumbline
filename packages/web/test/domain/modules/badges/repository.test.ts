import { describe, expect, it } from '@jest/globals';
import { BadgeRepository } from '@/domain/modules/badges/repository';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../helpers/graph';

describe('sitesOfRepo', () => {
  it('reads how each site of the repository stands, and no other site', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    await graphOf(db).domains.repository.addDomain(2, 'b.test', 'acme/site');
    await graphOf(db).domains.repository.addDomain(1, 'c.test', 'acme/other');
    await graphOf(db).domains.repository.addDomain(1, 'by-hand.test');
    await graphOf(db).live.repository.markChecked(1, 'a.test', {
      counts: { errors: 2, warnings: 1, hints: 0 },
      at: 't',
    });
    const sites = await new BadgeRepository(db).sitesOfRepo('acme/site');
    expect(sites).toHaveLength(2);
    expect(sites).toContainEqual({ state: 'failing', errors: 2, warnings: 1 });
    expect(sites).toContainEqual({
      state: 'unchecked',
      errors: 0,
      warnings: 0,
    });
  });
});
