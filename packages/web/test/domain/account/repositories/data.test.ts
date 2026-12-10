import { describe, expect, it } from '@jest/globals';
import { AccountRepository } from '@/domain/account/repositories/data';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../helpers/db/sqlite-db';

/** Two people, each with a domain, a report and a sign-in with its session and linked account, and a connected app with its tokens. */
function seeded() {
  const made = sqliteDatabase(...APP_MIGRATIONS);
  const { raw } = made;
  for (const uid of [1, 2]) {
    raw
      .prepare(
        "INSERT INTO users (id, email, created_at, updated_at) VALUES (?, 'a@b.com', 'now', 'now')",
      )
      .run(uid);
    raw
      .prepare(
        "INSERT INTO user (id, name, email, email_verified, created_at, updated_at, app_user_id) VALUES (?, 'A', ?, 1, 0, 0, ?)",
      )
      .run(`u${uid}`, `u${uid}@x.com`, uid);
    raw
      .prepare(
        'INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, 0, ?, 0, 0, ?)',
      )
      .run(`s${uid}`, `s${uid}`, `u${uid}`);
    raw
      .prepare(
        "INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at) VALUES (?, ?, 'google', ?, 0, 0)",
      )
      .run(`a${uid}`, `a${uid}`, `u${uid}`);
    raw
      .prepare(
        "INSERT INTO domains (id, user_id, host, created_at, updated_at) VALUES (?, ?, 'example.com', 'now', 'now')",
      )
      .run(`d${uid}`, uid);
    raw
      .prepare(
        "INSERT INTO reports (id, domain_id, user_id, url, passed, warned, failed, skipped, outcomes, created_at) VALUES (?, ?, ?, 'https://example.com/', 0, 0, 0, 0, '[]', 'now')",
      )
      .run(`r${uid}`, `d${uid}`, uid);
    raw
      .prepare(
        "INSERT INTO oauth_client (id, client_id, redirect_uris) VALUES (?, ?, '[]') ON CONFLICT DO NOTHING",
      )
      .run('c1', 'c1');
    raw
      .prepare(
        "INSERT INTO oauth_consent (id, client_id, user_id, scopes) VALUES (?, 'c1', ?, '[]')",
      )
      .run(`k${uid}`, `u${uid}`);
    raw
      .prepare(
        "INSERT INTO oauth_access_token (id, token, client_id, user_id, scopes) VALUES (?, ?, 'c1', ?, '[]')",
      )
      .run(`t${uid}`, `t${uid}`, `u${uid}`);
    raw
      .prepare(
        "INSERT INTO oauth_refresh_token (id, token, client_id, user_id, scopes) VALUES (?, ?, 'c1', ?, '[]')",
      )
      .run(`f${uid}`, `f${uid}`, `u${uid}`);
    raw
      .prepare(
        "INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, 'p', 'a', 'now')",
      )
      .run(`https://push.test/${uid}`, uid);
    raw
      .prepare(
        "INSERT INTO live_events (id, user_id, payload, created_at) VALUES (?, ?, '{}', 'now')",
      )
      .run(uid, uid);
    raw
      .prepare(
        "INSERT INTO github_links (user_id, github_id, login, created_at, updated_at) VALUES (?, ?, 'octo', 'now', 'now')",
      )
      .run(uid, 1000 + uid);
    raw
      .prepare(
        "INSERT INTO github_installations (installation_id, user_id, account_login, created_at, updated_at) VALUES (?, ?, 'acme', 'now', 'now')",
      )
      .run(500 + uid, uid);
    raw
      .prepare(
        "INSERT INTO github_repos (installation_id, full_name, user_id, default_branch, hosts, analysed_at) VALUES (?, ?, ?, 'master', '[]', 'now')",
      )
      .run(500 + uid, `acme/r${uid}`, uid);
    raw
      .prepare(
        "INSERT INTO user_repositories (user_id, repo, granted_at) VALUES (?, ?, 'now')",
      )
      .run(uid, `acme/r${uid}`);
    raw
      .prepare(
        "INSERT INTO suite_runs (user_id, host, status, ran_at, findings) VALUES (?, 'example.com', 0, 'now', '[]')",
      )
      .run(uid);
  }
  return made;
}

/** The ids left in a table's key column, sorted. */
function left(
  raw: ReturnType<typeof seeded>['raw'],
  table: string,
  column: string,
): string[] {
  return raw
    .prepare(`SELECT ${column} AS id FROM ${table} ORDER BY ${column}`)
    .all()
    .map((row) => String(row['id']));
}

const TABLES = [
  ['users', 'id', ['2']],
  ['domains', 'id', ['d2']],
  ['reports', 'id', ['r2']],
  ['user', 'id', ['u2']],
  ['session', 'id', ['s2']],
  ['account', 'id', ['a2']],
  ['oauth_consent', 'id', ['k2']],
  ['oauth_access_token', 'id', ['t2']],
  ['oauth_refresh_token', 'id', ['f2']],
  ['push_subscriptions', 'endpoint', ['https://push.test/2']],
  ['live_events', 'id', ['2']],
  ['github_links', 'user_id', ['2']],
  ['github_installations', 'installation_id', ['502']],
  ['github_repos', 'full_name', ['acme/r2']],
  ['user_repositories', 'repo', ['acme/r2']],
  ['suite_runs', 'user_id', ['2']],
] as const;

describe('deleteAccountData', () => {
  it.each(TABLES)(
    'removes the person’s rows from %s and keeps everyone else’s',
    async (table, column, kept) => {
      const { db, raw } = seeded();
      await new AccountRepository(db).deleteAccountData(1);
      expect(left(raw, table, column)).toEqual(kept);
    },
  );

  it('changes nothing for an account that does not exist', async () => {
    const { db, raw } = seeded();
    await new AccountRepository(db).deleteAccountData(99);
    expect(left(raw, 'users', 'id')).toEqual(['1', '2']);
  });
});
