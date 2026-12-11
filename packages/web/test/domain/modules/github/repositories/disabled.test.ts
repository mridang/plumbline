import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { ACCESS_TTL_MS } from '@/domain/modules/live';
import { GithubRepository } from '@/domain/modules/github/repositories/links';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../../helpers/db/sqlite-db';
import { graphOf } from '../../../../helpers/graph';

const made = () => sqliteDatabase(...APP_MIGRATIONS);
const empty = () => made().db;

describe('turning checks off', () => {
  it('says whether a repository is off, and only that one', async () => {
    const db = empty();
    expect(await services(db).github.disabled.isRepoDisabled('o/a')).toBe(
      false,
    );
    await services(db).github.disabled.disableRepo(1, 'o/a');
    expect(await services(db).github.disabled.isRepoDisabled('o/a')).toBe(true);
    expect(await services(db).github.disabled.isRepoDisabled('o/b')).toBe(
      false,
    );
  });

  it('says whether it changed anything, so a second request does no more', async () => {
    const db = empty();
    expect([
      await services(db).github.disabled.disableRepo(1, 'o/a'),
      await services(db).github.disabled.disableRepo(2, 'o/a'),
    ]).toEqual([true, false]);
    expect([
      await services(db).github.disabled.enableRepo('o/a'),
      await services(db).github.disabled.enableRepo('o/a'),
    ]).toEqual([true, false]);
    expect(await services(db).github.disabled.isRepoDisabled('o/a')).toBe(
      false,
    );
  });

  it('lists the repositories off that the person can see, theirs or shared with them', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'o/mine');
    await graphOf(db).domains.repository.addDomain(2, 'b.test', 'o/shared');
    await graphOf(db).domains.repository.addDomain(2, 'c.test', 'o/private');
    await graphOf(db).live.access.replaceAccess(1, ['o/shared']);
    await services(db).github.disabled.disableRepo(2, 'o/mine');
    await services(db).github.disabled.disableRepo(2, 'o/shared');
    await services(db).github.disabled.disableRepo(2, 'o/private');
    expect(
      [...(await services(db).github.disabled.disabledRepos(1))].toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    ).toEqual(['o/mine', 'o/shared']);
  });

  it('stops the sites of the repository showing as checking', async () => {
    const { db, raw } = made();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'o/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'o/b');
    await graphOf(db).domains.repository.markChecking(
      1,
      'a.test',
      '2026-01-01T00:00:00.000Z',
    );
    await graphOf(db).domains.repository.markChecking(
      1,
      'b.test',
      '2026-01-01T00:00:00.000Z',
    );
    await services(db).github.disabled.stopChecking('o/a');
    const rows = raw
      .prepare('select host, checking_since from domains order by host')
      .all();
    expect(rows).toEqual([
      { host: 'a.test', checking_since: null },
      { host: 'b.test', checking_since: '2026-01-01T00:00:00.000Z' },
    ]);
  });
});

describe('canSeeRepo', () => {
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
    await graphOf(db).live.access.replaceAccess(1, ['o/shared']);
    expect(await services(db).github.disabled.canSeeRepo(1, 'o/mine')).toBe(
      true,
    );
    expect(await services(db).github.disabled.canSeeRepo(1, 'o/shared')).toBe(
      true,
    );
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
    await graphOf(db).live.access.replaceAccess(
      1,
      ['o/old'],
      '2026-01-01T00:00:00.000Z',
    );
    const later = Date.parse('2026-01-01T00:00:00.000Z') + ACCESS_TTL_MS + 1;
    expect(
      await services(db).github.disabled.canSeeRepo(1, 'o/other', later),
    ).toBe(false);
    expect(
      await services(db).github.disabled.canSeeRepo(1, 'o/nothing', later),
    ).toBe(false);
    expect(
      await services(db).github.disabled.canSeeRepo(1, 'o/old', later),
    ).toBe(false);
  });
});

/** A repository as the analysis of an installation stores it. */
const analysed = (fullName: string) => ({
  full_name: fullName,
  default_branch: 'main',
  hosts: [],
});

describe('canManageRepo', () => {
  it('is true for the person who installed the app for the repository, and only for them', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 10, 'acme');
    await new GithubRepository(db).saveRepos(1, 10, [analysed('acme/site')]);
    expect(
      await services(db).github.disabled.canManageRepo(1, 'acme/site'),
    ).toBe(true);
    expect(
      await services(db).github.disabled.canManageRepo(2, 'acme/site'),
    ).toBe(false);
  });

  it('is false for a person who only sees the repository, through a site or through access', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 10, 'acme');
    await new GithubRepository(db).saveRepos(1, 10, [analysed('acme/site')]);
    await graphOf(db).domains.repository.addDomain(2, 'a.test', 'acme/site');
    await graphOf(db).live.access.replaceAccess(3, ['acme/site']);
    expect(await services(db).github.disabled.canSeeRepo(2, 'acme/site')).toBe(
      true,
    );
    expect(
      await services(db).github.disabled.canManageRepo(2, 'acme/site'),
    ).toBe(false);
    expect(
      await services(db).github.disabled.canManageRepo(3, 'acme/site'),
    ).toBe(false);
  });

  it('is false for a repository no installation covers', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    expect(
      await services(db).github.disabled.canManageRepo(1, 'acme/site'),
    ).toBe(false);
    expect(
      await services(db).github.disabled.canManageRepo(1, 'acme/unknown'),
    ).toBe(false);
  });

  it('is false when the installation is unknown, whatever its repositories say', async () => {
    const db = empty();
    await new GithubRepository(db).saveRepos(1, 10, [analysed('acme/orphan')]);
    expect(
      await services(db).github.disabled.canManageRepo(1, 'acme/orphan'),
    ).toBe(false);
  });

  it('follows the installation, not the user the repository row was stored for', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 10, 'acme');
    await new GithubRepository(db).saveRepos(2, 10, [analysed('acme/site')]);
    expect(
      await services(db).github.disabled.canManageRepo(1, 'acme/site'),
    ).toBe(true);
    expect(
      await services(db).github.disabled.canManageRepo(2, 'acme/site'),
    ).toBe(false);
  });
});

describe('manageableRepos', () => {
  it('lists the repositories of the installations the person owns', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 10, 'acme');
    await new GithubRepository(db).saveInstallation(2, 20, 'other');
    await new GithubRepository(db).saveRepos(1, 10, [
      analysed('acme/a'),
      analysed('acme/b'),
    ]);
    await new GithubRepository(db).saveRepos(2, 20, [analysed('other/c')]);
    expect(
      [...(await services(db).github.disabled.manageableRepos(1))].toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    ).toEqual(['acme/a', 'acme/b']);
    expect([
      ...(await services(db).github.disabled.manageableRepos(3)),
    ]).toEqual([]);
  });
});

describe('turning checks off in plumbline.yaml', () => {
  it('is its own flag: off by file is off, but not off by the switch', async () => {
    const db = empty();
    expect(await services(db).github.disabled.disableRepoByFile('o/a')).toBe(
      true,
    );
    expect(await services(db).github.disabled.isRepoFileDisabled('o/a')).toBe(
      true,
    );
    expect(await services(db).github.disabled.isRepoSwitchedOff('o/a')).toBe(
      false,
    );
    expect(await services(db).github.disabled.isRepoDisabled('o/a')).toBe(true);
    expect(await services(db).github.disabled.isRepoDisabled('o/b')).toBe(
      false,
    );
  });

  it('says whether it changed anything', async () => {
    const db = empty();
    expect([
      await services(db).github.disabled.disableRepoByFile('o/a'),
      await services(db).github.disabled.disableRepoByFile('o/a'),
    ]).toEqual([true, false]);
    expect([
      await services(db).github.disabled.enableRepoByFile('o/a'),
      await services(db).github.disabled.enableRepoByFile('o/a'),
    ]).toEqual([true, false]);
  });

  it('keeps the switch: the repository is off while either is', async () => {
    const db = empty();
    await services(db).github.disabled.disableRepo(1, 'o/a');
    await services(db).github.disabled.disableRepoByFile('o/a');
    await services(db).github.disabled.enableRepoByFile('o/a');
    expect(await services(db).github.disabled.isRepoDisabled('o/a')).toBe(true);
    await services(db).github.disabled.enableRepo('o/a');
    expect(await services(db).github.disabled.isRepoDisabled('o/a')).toBe(
      false,
    );
  });

  it('lists, for a person, the repositories off by file that they can see, and counts them as off', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'o/mine');
    await graphOf(db).domains.repository.addDomain(2, 'b.test', 'o/shared');
    await graphOf(db).domains.repository.addDomain(2, 'c.test', 'o/private');
    await graphOf(db).live.access.replaceAccess(1, ['o/shared']);
    for (const repo of ['o/mine', 'o/shared', 'o/private']) {
      await services(db).github.disabled.disableRepoByFile(repo);
    }
    expect(
      [...(await services(db).github.disabled.fileDisabledRepos(1))].toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    ).toEqual(['o/mine', 'o/shared']);
    expect(
      [...(await services(db).github.disabled.disabledRepos(1))].toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    ).toEqual(['o/mine', 'o/shared']);
  });
});
