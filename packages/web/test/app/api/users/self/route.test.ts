import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DELETE, GET, PATCH, dynamic } from '@/app/api/users/self/route';
import { AUTH_ENV, signedInCookie } from '../../../../helpers/session';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import type { DatabaseSync } from 'node:sqlite';

const URL = 'https://app.test/api/users/self';

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header of the signed-in caller. */
let cookie: string;

/** The ids left in a table, sorted. */
const left = (table: string, column = 'id') =>
  raw
    .prepare(`SELECT ${column} AS id FROM ${table} ORDER BY ${column}`)
    .all()
    .map((row) => String(row['id']));

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (7, 'a@b.com', '2026-01-01', 'now'), (8, 'c@d.com', 'now', 'now')",
    )
    .run();
  cookie = await signedInCookie({ id: 7, email: 'a@b.com' });
  await signedInCookie({ id: 8, email: 'c@d.com' });
  raw
    .prepare(
      "INSERT INTO oauth_client (id, client_id, redirect_uris) VALUES ('c', 'c', '[]')",
    )
    .run();
  raw
    .prepare(
      "INSERT INTO oauth_consent (id, client_id, user_id, scopes) SELECT 'g' || app_user_id, 'c', id, '[]' FROM user",
    )
    .run();
  raw
    .prepare(
      "INSERT INTO oauth_access_token (id, token, client_id, user_id, scopes) SELECT 't' || app_user_id, 't' || app_user_id, 'c', id, '[]' FROM user",
    )
    .run();
});

afterEach(() => restore());

/** A GET of the account with the given headers. */
const read = async (headers?: Record<string, string>) =>
  GET(new Request(URL, { headers: headers ?? { cookie } }));

/** A DELETE of the account with the given headers. */
const remove = async (headers?: Record<string, string>) =>
  DELETE(
    new Request(URL, { method: 'DELETE', headers: headers ?? { cookie } }),
  );

describe('PATCH /api/users/self', () => {
  it('is not offered: there is nothing to change, so Next answers 405', () => {
    expect(PATCH).toBeUndefined();
  });
});

describe('GET /api/users/self', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('answers the account the session cookie names', async () => {
    const res = await read();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email: 'a@b.com' });
  });

  it('shows who the person is and nothing internal', async () => {
    raw
      .prepare(
        "UPDATE users SET name = 'Ada', picture = 'https://pics.example/ada' WHERE id = 7",
      )
      .run();
    const res = await read();
    expect(await res.json()).toEqual({
      email: 'a@b.com',
      name: 'Ada',
      picture: 'https://pics.example/ada',
      created_at: '2026-01-01',
    });
  });

  it('is never kept by a shared cache', async () => {
    const res = await read();
    expect(res.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('answers 401 without a session cookie', async () => {
    const res = await read({});
    expect(res.status).toBe(401);
  });

  it('answers 401 once the session has been ended everywhere', async () => {
    raw.prepare('DELETE FROM session').run();
    const res = await read();
    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/users/self', () => {
  it('answers 204', async () => {
    const res = await remove();
    expect(res.status).toBe(204);
  });

  it('clears the session cookie', async () => {
    const res = await remove();
    expect(res.headers.get('set-cookie')).toContain('session_token=;');
  });

  it('ends the session: the same cookie no longer works', async () => {
    await remove();
    const res = await read();
    expect(res.status).toBe(401);
  });

  it('deletes the account and nobody else’s', async () => {
    await remove();
    expect(left('users')).toEqual(['8']);
  });

  it('deletes the person’s consents and nobody else’s', async () => {
    await remove();
    expect(left('oauth_consent')).toEqual(['g8']);
  });

  it('deletes the tokens of the person’s connected apps and nobody else’s', async () => {
    await remove();
    expect(left('oauth_access_token')).toEqual(['t8']);
  });

  it('answers 401 without a session cookie, and deletes nothing', async () => {
    const res = await remove({});
    expect(res.status).toBe(401);
    expect(left('users')).toEqual(['7', '8']);
  });

  it('answers 401 once the session has been ended everywhere', async () => {
    raw.prepare('DELETE FROM session').run();
    const res = await remove();
    expect(res.status).toBe(401);
  });

  it('answers 403 for a request from another site, and deletes nothing', async () => {
    const res = await remove({ cookie, 'sec-fetch-site': 'cross-site' });
    expect(res.status).toBe(403);
    expect(left('users')).toEqual(['7', '8']);
  });
});
