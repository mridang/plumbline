import { describe, expect, it } from '@jest/globals';
import { GithubRepository } from '@/domain/modules/github/repositories/links';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../../helpers/db/sqlite-db';

const empty = () => sqliteDatabase(...APP_MIGRATIONS).db;

describe('linkAccount', () => {
  it('connects a GitHub account to a person and renames it when the login changes', async () => {
    const db = empty();
    expect(
      await new GithubRepository(db).linkAccount(1, { id: 10, login: 'old' }),
    ).toBe(true);
    expect(
      await new GithubRepository(db).linkAccount(1, { id: 10, login: 'new' }),
    ).toBe(true);
    expect(await new GithubRepository(db).getLink(1)).toMatchObject({
      github_id: 10,
      login: 'new',
    });
  });

  it('refuses an account that belongs to someone else', async () => {
    const db = empty();
    await new GithubRepository(db).linkAccount(1, { id: 10, login: 'a' });
    expect(
      await new GithubRepository(db).linkAccount(2, { id: 10, login: 'a' }),
    ).toBe(false);
    expect(await new GithubRepository(db).getLink(2)).toBeUndefined();
  });

  it('lets a person move to another GitHub account', async () => {
    const db = empty();
    await new GithubRepository(db).linkAccount(1, { id: 10, login: 'a' });
    expect(
      await new GithubRepository(db).linkAccount(1, { id: 11, login: 'b' }),
    ).toBe(true);
    const link = await new GithubRepository(db).getLink(1);
    expect(link?.github_id).toBe(11);
  });
});

describe('installations', () => {
  it("records an installation as the person's and lists theirs", async () => {
    const db = empty();
    expect(
      await new GithubRepository(db).saveInstallation(1, 100, 'acme'),
    ).toBe(true);
    expect(
      await new GithubRepository(db).saveInstallation(1, 100, 'acme-renamed'),
    ).toBe(true);
    await new GithubRepository(db).saveInstallation(2, 200, 'other');
    const installations = await new GithubRepository(db).listInstallations(1);
    expect(installations.map((index) => index.account_login)).toEqual([
      'acme-renamed',
    ]);
    expect(await new GithubRepository(db).ownerOfInstallation(100)).toBe(1);
    expect(
      await new GithubRepository(db).ownerOfInstallation(999),
    ).toBeUndefined();
  });

  it('does not hand an installation to someone else', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 100, 'acme');
    expect(
      await new GithubRepository(db).saveInstallation(2, 100, 'acme'),
    ).toBe(false);
    expect(await new GithubRepository(db).ownerOfInstallation(100)).toBe(1);
  });

  it('forgets an installation with its repositories', async () => {
    const db = empty();
    await new GithubRepository(db).saveInstallation(1, 100, 'acme');
    await new GithubRepository(db).saveRepos(1, 100, [
      { full_name: 'a/b', default_branch: 'main', hosts: [] },
    ]);
    await new GithubRepository(db).removeInstallation(100);
    expect(await new GithubRepository(db).listInstallations(1)).toEqual([]);
    expect(await new GithubRepository(db).listRepos(1)).toEqual([]);
  });
});

describe('repositories', () => {
  const repo = (name: string, hosts: string[] = []) => ({
    full_name: name,
    default_branch: 'main',
    hosts,
  });

  it('stores them with their hosts, by name, and updates them in place', async () => {
    const db = empty();
    await new GithubRepository(db).saveRepos(1, 100, [
      repo('a/z', ['z.example.com']),
      repo('a/b'),
    ]);
    await new GithubRepository(db).saveRepos(1, 100, [
      repo('a/z', ['z2.example.com']),
      repo('a/b'),
    ]);
    const repos = await new GithubRepository(db).listRepos(1);
    expect(repos.map((r) => [r.full_name, r.hosts])).toEqual([
      ['a/b', []],
      ['a/z', ['z2.example.com']],
    ]);
  });

  it('forgets those no longer given, and all of them for an empty list', async () => {
    const db = empty();
    await new GithubRepository(db).saveRepos(1, 100, [
      repo('a/b'),
      repo('a/c'),
    ]);
    await new GithubRepository(db).saveRepos(1, 100, [repo('a/b')]);
    const repos = await new GithubRepository(db).listRepos(1);
    expect(repos.map((r) => r.full_name)).toEqual(['a/b']);
    await new GithubRepository(db).saveRepos(1, 100, []);
    expect(await new GithubRepository(db).listRepos(1)).toEqual([]);
  });

  it('stays inside the 100 values D1 binds per query, however many repositories there are', async () => {
    const made = sqliteDatabase(...APP_MIGRATIONS);
    const prepare = made.raw.prepare.bind(made.raw);
    made.raw.prepare = (sql: string) => {
      if ((sql.match(/\?/gu) ?? []).length > 100) {
        throw new Error('too many SQL variables');
      }
      return prepare(sql);
    };
    const names = Array.from({ length: 180 }, (_, index) => `a/r${index}`);
    await new GithubRepository(made.db).saveRepos(
      1,
      100,
      names.map((n) => repo(n)),
    );
    await new GithubRepository(made.db).saveRepos(
      1,
      100,
      names.slice(0, 100).map((n) => repo(n)),
    );
    expect(await new GithubRepository(made.db).listRepos(1)).toHaveLength(100);
  });

  it("keeps one person's repositories from another", async () => {
    const db = empty();
    await new GithubRepository(db).saveRepos(1, 100, [repo('a/b')]);
    await new GithubRepository(db).saveRepos(2, 200, [repo('c/d')]);
    const repos = await new GithubRepository(db).listRepos(1);
    expect(repos.map((r) => r.full_name)).toEqual(['a/b']);
  });

  it('reads hosts that are not a list of strings as none', async () => {
    const { db, raw } = sqliteDatabase(...APP_MIGRATIONS);
    for (const [name, hosts] of [
      ['a/1', 'nope'],
      ['a/2', '{"a":1}'],
      ['a/3', '[1]'],
    ]) {
      raw
        .prepare(
          "INSERT INTO github_repos VALUES (100, ?, 1, 'main', ?, 'now')",
        )
        .run(name!, hosts!);
    }
    const repos = await new GithubRepository(db).listRepos(1);
    expect(repos.map((r) => r.hosts)).toEqual([[], [], []]);
  });

  it('says which of some names the person has', async () => {
    const db = empty();
    await new GithubRepository(db).saveRepos(1, 100, [
      repo('a/b'),
      repo('a/c'),
    ]);
    expect(
      await new GithubRepository(db).reposNamed(1, ['a/b', 'x/y']),
    ).toEqual(['a/b']);
    expect(await new GithubRepository(db).reposNamed(1, [])).toEqual([]);
    expect(await new GithubRepository(db).reposNamed(2, ['a/b'])).toEqual([]);
  });
});

describe('unlinkAccount', () => {
  it('forgets the link, the installations and the repositories of the person only', async () => {
    const db = empty();
    await new GithubRepository(db).linkAccount(1, { id: 10, login: 'a' });
    await new GithubRepository(db).saveInstallation(1, 100, 'acme');
    await new GithubRepository(db).saveRepos(1, 100, [
      { full_name: 'a/b', default_branch: 'main', hosts: [] },
    ]);
    await new GithubRepository(db).linkAccount(2, { id: 20, login: 'b' });
    await new GithubRepository(db).unlinkAccount(1);
    expect(await new GithubRepository(db).getLink(1)).toBeUndefined();
    expect(await new GithubRepository(db).listInstallations(1)).toEqual([]);
    expect(await new GithubRepository(db).listRepos(1)).toEqual([]);
    expect(await new GithubRepository(db).getLink(2)).toBeDefined();
  });
});

/** A repository as the analysis of an installation stores it. */
const analysed = (fullName: string) => ({
  full_name: fullName,
  default_branch: 'main',
  hosts: [],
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
      [...(await new GithubRepository(db).manageableRepos(1))].toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    ).toEqual(['acme/a', 'acme/b']);
    expect([...(await new GithubRepository(db).manageableRepos(3))]).toEqual(
      [],
    );
  });
});
