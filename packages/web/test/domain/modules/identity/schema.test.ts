import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from '@jest/globals';

import { APP_MIGRATIONS, migrationSql } from '../../../helpers/db/migrations';
import type { SQLInputValue, SQLOutputValue } from 'node:sqlite';

/** The migration that moves sign-in to Better Auth and rebuilds `users`. */
const BETTER_AUTH = '0022_better_auth.sql';

/**
 * A database with every migration before the Better Auth one applied, foreign
 * keys on as they are in D1, and the people of each kind that existed then.
 */
function beforeTheMove(): DatabaseSync {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  for (const file of APP_MIGRATIONS.filter(
    (name) => Number(name.slice(0, 4)) < 22,
  )) {
    raw.exec(migrationSql(file));
  }
  const seed = (sql: string, ...values: readonly SQLInputValue[]) =>
    raw.prepare(sql).run(...values);
  // A Google person; a GitHub-only person; two more Google people who share
  // the first one's address (one of them GitHub-only with a real address); and
  // a Google person who linked a GitHub account.
  seed(
    "INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at, updated_at) VALUES (1, 'g-alice', 'Alice@Example.com', 'Alice', 'https://x/a.png', 0, '2026-01-01T10:00:00.123Z', '2026-01-02')",
  );
  seed(
    "INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at, updated_at) VALUES (2, 'github:42', '42+bob@users.noreply.github.com', 'Bob', NULL, 0, '2026-02-01', '2026-02-01')",
  );
  seed(
    "INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at, updated_at) VALUES (3, 'g-carol', 'alice@example.com', NULL, NULL, 0, '2026-03-01', '2026-03-01')",
  );
  seed(
    "INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at, updated_at) VALUES (4, 'github:77', 'alice@example.com', 'Alice GH', NULL, 0, '2026-04-01', '2026-04-01')",
  );
  seed(
    "INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at, updated_at) VALUES (5, 'g-dave', 'dave@example.com', 'Dave', NULL, 0, '2026-05-01', '2026-05-01')",
  );
  seed(
    "INSERT INTO github_links (user_id, github_id, login, created_at, updated_at) VALUES (2, 42, 'bob', '2026-02-01', '2026-02-01')",
  );
  seed(
    "INSERT INTO github_links (user_id, github_id, login, created_at, updated_at) VALUES (5, 55, 'dave', '2026-05-02', '2026-05-02')",
  );
  seed(
    "INSERT INTO github_installations (installation_id, user_id, account_login, created_at, updated_at) VALUES (9, 5, 'acme', '2026-05-02', '2026-05-02')",
  );
  seed(
    "INSERT INTO domains (id, user_id, host, checks, created_at, updated_at) VALUES ('d1', 1, 'a.example', NULL, '2026-01-03', '2026-01-03')",
  );
  seed(
    "INSERT INTO domains (id, user_id, host, checks, created_at, updated_at) VALUES ('d2', 2, 'b.example', NULL, '2026-02-03', '2026-02-03')",
  );
  seed(
    "INSERT INTO reports (id, domain_id, user_id, url, passed, warned, failed, skipped, outcomes, created_at) VALUES ('r1', 'd1', 1, 'https://a.example/', 3, 0, 0, 0, '[]', '2026-01-04')",
  );
  seed(
    "INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES ('https://push.example/e', 2, 'p', 'a', '2026-02-05')",
  );
  seed(
    "INSERT INTO user_repositories (user_id, repo, granted_at) VALUES (2, 'acme/site', '2026-02-06')",
  );
  return raw;
}

/** The Better Auth sign-in for a provider account, as the app resolves it: the account's user, then its app id. */
function resolve(
  raw: DatabaseSync,
  provider: string,
  accountId: string,
): SQLOutputValue | undefined {
  const row = raw
    .prepare(
      'SELECT u.app_user_id AS id FROM account a JOIN user u ON u.id = a.user_id WHERE a.provider_id = ? AND a.account_id = ?',
    )
    .get(provider, accountId);
  return row?.['id'];
}

/** How many rows a table holds. */
function count(raw: DatabaseSync, table: string): number {
  return Number(raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.['n']);
}

describe('the Better Auth migration', () => {
  it('keeps every row of the tables that are not sign-in', () => {
    const raw = beforeTheMove();
    const before = {
      domains: count(raw, 'domains'),
      reports: count(raw, 'reports'),
      github_links: count(raw, 'github_links'),
      github_installations: count(raw, 'github_installations'),
      push_subscriptions: count(raw, 'push_subscriptions'),
      user_repositories: count(raw, 'user_repositories'),
    };
    raw.exec(migrationSql(BETTER_AUTH));
    expect({
      domains: count(raw, 'domains'),
      reports: count(raw, 'reports'),
      github_links: count(raw, 'github_links'),
      github_installations: count(raw, 'github_installations'),
      push_subscriptions: count(raw, 'push_subscriptions'),
      user_repositories: count(raw, 'user_repositories'),
    }).toEqual(before);
  });

  it('keeps every person and their profile in users', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(
      raw
        .prepare('SELECT id, email, name, picture FROM users ORDER BY id')
        .all(),
    ).toEqual([
      {
        id: 1,
        email: 'Alice@Example.com',
        name: 'Alice',
        picture: 'https://x/a.png',
      },
      {
        id: 2,
        email: '42+bob@users.noreply.github.com',
        name: 'Bob',
        picture: null,
      },
      { id: 3, email: 'alice@example.com', name: null, picture: null },
      { id: 4, email: 'alice@example.com', name: 'Alice GH', picture: null },
      { id: 5, email: 'dave@example.com', name: 'Dave', picture: null },
    ]);
  });

  it('drops google_sub from users and breaks no foreign key', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    const columns = raw
      .prepare("SELECT name FROM pragma_table_info('users')")
      .all()
      .map((row) => row['name']);
    expect(columns).not.toContain('google_sub');
    expect(raw.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('gives each person a Better Auth user that points back at their users.id', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(
      raw
        .prepare('SELECT id, app_user_id FROM user ORDER BY app_user_id')
        .all(),
    ).toEqual([
      { id: 'legacy-1', app_user_id: 1 },
      { id: 'legacy-2', app_user_id: 2 },
      { id: 'legacy-3', app_user_id: 3 },
      { id: 'legacy-4', app_user_id: 4 },
      { id: 'legacy-5', app_user_id: 5 },
    ]);
  });

  it('keeps one address per email and gives the rest a placeholder', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(
      raw
        .prepare(
          'SELECT id, email FROM user WHERE app_user_id IN (1, 3, 4) ORDER BY app_user_id',
        )
        .all(),
    ).toEqual([
      { id: 'legacy-1', email: 'alice@example.com' },
      { id: 'legacy-3', email: 'legacy-3@duplicate.invalid' },
      { id: 'legacy-4', email: 'legacy-4@duplicate.invalid' },
    ]);
  });

  it('marks a Google address verified and a GitHub-only one not', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(
      raw
        .prepare(
          'SELECT app_user_id, email_verified FROM user ORDER BY app_user_id',
        )
        .all(),
    ).toEqual([
      { app_user_id: 1, email_verified: 1 },
      { app_user_id: 2, email_verified: 0 },
      { app_user_id: 3, email_verified: 1 },
      { app_user_id: 4, email_verified: 0 },
      { app_user_id: 5, email_verified: 1 },
    ]);
  });

  it('turns the old ISO times into epoch milliseconds', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(
      raw.prepare("SELECT created_at FROM user WHERE id = 'legacy-1'").get(),
    ).toEqual({ created_at: Date.parse('2026-01-01T10:00:00.123Z') });
  });

  it('finds a Google person by the account they signed in with', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(resolve(raw, 'google', 'g-alice')).toBe(1);
    expect(resolve(raw, 'google', 'g-carol')).toBe(3);
    expect(resolve(raw, 'google', 'g-dave')).toBe(5);
  });

  it('finds a GitHub-only person by GitHub id, not by their shared address', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(resolve(raw, 'github', '42')).toBe(2);
    expect(resolve(raw, 'github', '77')).toBe(4);
  });

  it('finds a person who linked GitHub by the linked GitHub id', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(resolve(raw, 'github', '55')).toBe(5);
  });

  it('keeps each GitHub id on one account only', () => {
    const raw = beforeTheMove();
    raw.exec(migrationSql(BETTER_AUTH));
    expect(
      raw
        .prepare(
          "SELECT COUNT(*) AS n FROM account WHERE provider_id = 'github' AND account_id = '42'",
        )
        .get(),
    ).toEqual({ n: 1 });
  });
});
