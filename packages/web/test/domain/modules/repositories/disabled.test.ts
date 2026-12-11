import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { GithubRepository } from '@/domain/modules/github/repositories/links';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../helpers/db/sqlite-db';
import { graphOf } from '../../../helpers/graph';

const made = () => sqliteDatabase(...APP_MIGRATIONS);
const empty = () => made().db;

describe('turning checks off', () => {
  it('says whether a repository is off, and only that one', async () => {
    const db = empty();
    expect(await services(db).repositories.disabled.isRepoDisabled('o/a')).toBe(
      false,
    );
    await services(db).repositories.disabled.disableRepo(1, 'o/a');
    expect(await services(db).repositories.disabled.isRepoDisabled('o/a')).toBe(
      true,
    );
    expect(await services(db).repositories.disabled.isRepoDisabled('o/b')).toBe(
      false,
    );
  });

  it('says whether it changed anything, so a second request does no more', async () => {
    const db = empty();
    expect([
      await services(db).repositories.disabled.disableRepo(1, 'o/a'),
      await services(db).repositories.disabled.disableRepo(2, 'o/a'),
    ]).toEqual([true, false]);
    expect([
      await services(db).repositories.disabled.enableRepo('o/a'),
      await services(db).repositories.disabled.enableRepo('o/a'),
    ]).toEqual([true, false]);
    expect(await services(db).repositories.disabled.isRepoDisabled('o/a')).toBe(
      false,
    );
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
    await services(db).repositories.disabled.stopChecking('o/a');
    const rows = raw
      .prepare('select host, checking_since from domains order by host')
      .all();
    expect(rows).toEqual([
      { host: 'a.test', checking_since: null },
      { host: 'b.test', checking_since: '2026-01-01T00:00:00.000Z' },
    ]);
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
      await services(db).repositories.disabled.canManageRepo(1, 'acme/site'),
    ).toBe(true);
    expect(
      await services(db).repositories.disabled.canManageRepo(2, 'acme/site'),
    ).toBe(false);
  });

  it('is false for a person who only sees the repository, through a site or through access', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 10, 'acme');
    await new GithubRepository(db).saveRepos(1, 10, [analysed('acme/site')]);
    await graphOf(db).domains.repository.addDomain(2, 'a.test', 'acme/site');
    await graphOf(db).repositories.access.replaceAccess(3, ['acme/site']);
    expect(await services(db).findVisibleRepo.canSee(2, 'acme/site')).toBe(
      true,
    );
    expect(
      await services(db).repositories.disabled.canManageRepo(2, 'acme/site'),
    ).toBe(false);
    expect(
      await services(db).repositories.disabled.canManageRepo(3, 'acme/site'),
    ).toBe(false);
  });

  it('is false for a repository no installation covers', async () => {
    const db = empty();
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    expect(
      await services(db).repositories.disabled.canManageRepo(1, 'acme/site'),
    ).toBe(false);
    expect(
      await services(db).repositories.disabled.canManageRepo(1, 'acme/unknown'),
    ).toBe(false);
  });

  it('is false when the installation is unknown, whatever its repositories say', async () => {
    const db = empty();
    await new GithubRepository(db).saveRepos(1, 10, [analysed('acme/orphan')]);
    expect(
      await services(db).repositories.disabled.canManageRepo(1, 'acme/orphan'),
    ).toBe(false);
  });

  it('follows the installation, not the user the repository row was stored for', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 10, 'acme');
    await new GithubRepository(db).saveRepos(2, 10, [analysed('acme/site')]);
    expect(
      await services(db).repositories.disabled.canManageRepo(1, 'acme/site'),
    ).toBe(true);
    expect(
      await services(db).repositories.disabled.canManageRepo(2, 'acme/site'),
    ).toBe(false);
  });
});

describe('turning checks off in plumbline.yaml', () => {
  it('is its own flag: off by file is off, but not off by the switch', async () => {
    const db = empty();
    expect(
      await services(db).repositories.disabled.disableRepoByFile('o/a'),
    ).toBe(true);
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('o/a'),
    ).toBe(true);
    expect(
      await services(db).repositories.disabled.isRepoSwitchedOff('o/a'),
    ).toBe(false);
    expect(await services(db).repositories.disabled.isRepoDisabled('o/a')).toBe(
      true,
    );
    expect(await services(db).repositories.disabled.isRepoDisabled('o/b')).toBe(
      false,
    );
  });

  it('says whether it changed anything', async () => {
    const db = empty();
    expect([
      await services(db).repositories.disabled.disableRepoByFile('o/a'),
      await services(db).repositories.disabled.disableRepoByFile('o/a'),
    ]).toEqual([true, false]);
    expect([
      await services(db).repositories.disabled.enableRepoByFile('o/a'),
      await services(db).repositories.disabled.enableRepoByFile('o/a'),
    ]).toEqual([true, false]);
  });

  it('keeps the switch: the repository is off while either is', async () => {
    const db = empty();
    await services(db).repositories.disabled.disableRepo(1, 'o/a');
    await services(db).repositories.disabled.disableRepoByFile('o/a');
    await services(db).repositories.disabled.enableRepoByFile('o/a');
    expect(await services(db).repositories.disabled.isRepoDisabled('o/a')).toBe(
      true,
    );
    await services(db).repositories.disabled.enableRepo('o/a');
    expect(await services(db).repositories.disabled.isRepoDisabled('o/a')).toBe(
      false,
    );
  });
});
