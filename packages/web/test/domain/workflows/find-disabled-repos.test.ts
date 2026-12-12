import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';

import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteDatabase } from '../../helpers/db/sqlite-db';
import { graphOf } from '../../helpers/graph';

const empty = () => sqliteDatabase(...APP_MIGRATIONS).db;

describe('FindDisabledRepos', () => {
  it('lists the repositories off that the person can see, theirs or shared with them', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'o/mine');
    await graphOf(db).domains.repository.addDomain(2, 'b.test', 'o/shared');
    await graphOf(db).domains.repository.addDomain(2, 'c.test', 'o/private');
    await graphOf(db).repositories.access.replaceAccess(1, ['o/shared']);
    await services(db).repositories.disabled.disableRepo(2, 'o/mine');
    await services(db).repositories.disabled.disableRepo(2, 'o/shared');
    await services(db).repositories.disabled.disableRepo(2, 'o/private');
    const listed = await services(db).findDisabledRepos.of(1);
    expect(
      [...listed.disabled].toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['o/mine', 'o/shared']);
  });

  it('lists, for a person, the repositories off by file that they can see, and counts them as off', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'o/mine');
    await graphOf(db).domains.repository.addDomain(2, 'b.test', 'o/shared');
    await graphOf(db).domains.repository.addDomain(2, 'c.test', 'o/private');
    await graphOf(db).repositories.access.replaceAccess(1, ['o/shared']);
    for (const repo of ['o/mine', 'o/shared', 'o/private']) {
      await services(db).repositories.disabled.disableRepoByFile(repo);
    }
    const listed = await services(db).findDisabledRepos.of(1);
    expect(
      [...listed.byFile].toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['o/mine', 'o/shared']);
    const listedAgain = await services(db).findDisabledRepos.of(1);
    expect(
      [...listedAgain.disabled].toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    ).toEqual(['o/mine', 'o/shared']);
  });
});
