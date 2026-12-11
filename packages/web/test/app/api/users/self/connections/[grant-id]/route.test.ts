import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DELETE } from '@/app/api/users/self/connections/[grant-id]/route';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../../helpers/db/sqlite-d1';
import { APP_MIGRATIONS } from '../../../../../../helpers/db/migrations';
import { AUTH_ENV, signedInCookie } from '../../../../../../helpers/session';
import type { DatabaseSync } from 'node:sqlite';

let raw: DatabaseSync;
let restore: () => void;
let cookie: string;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (7, 'a@b.com', 'now', 'now'), (8, 'c@d.com', 'now', 'now')",
    )
    .run();
  cookie = await signedInCookie({ id: 7, email: 'a@b.com' });
  await signedInCookie({ id: 8, email: 'c@d.com' });
  raw
    .prepare(
      "INSERT INTO oauth_client (id, client_id, name, redirect_uris) VALUES ('c1', 'c1', 'Claude', '[]')",
    )
    .run();
  const consent = raw.prepare(
    "INSERT INTO oauth_consent (id, client_id, user_id, scopes) SELECT ?, 'c1', id, '[]' FROM user WHERE app_user_id = ?",
  );
  consent.run('k7', 7);
  consent.run('k8', 8);
  const token = raw.prepare(
    "INSERT INTO oauth_access_token (id, token, client_id, user_id, scopes) SELECT ?, ?, 'c1', id, '[]' FROM user WHERE app_user_id = ?",
  );
  token.run('t7', 't7', 7);
  token.run('t8', 't8', 8);
});

afterEach(() => restore());

const URL = 'https://app.test/api/users/self/connections';

const del = async (id: string, headers?: Record<string, string>) =>
  DELETE(
    new Request(`${URL}/${id}`, {
      method: 'DELETE',
      headers: { 'sec-fetch-site': 'same-origin', ...(headers ?? { cookie }) },
    }),
    { params: Promise.resolve({ 'grant-id': id }) },
  );

const left = (table: string) =>
  raw
    .prepare(`SELECT id FROM ${table} ORDER BY id`)
    .all()
    .map((row) => row['id']);

describe('DELETE /api/users/self/connections/:grant_id', () => {
  it('disconnects the app with 204, taking its tokens with it', async () => {
    const res = await del('k7');
    expect(res.status).toBe(204);
    expect(left('oauth_consent')).toEqual(['k8']);
    expect(left('oauth_access_token')).toEqual(['t8']);
  });

  it("answers 404 for another person's connection and leaves it alone", async () => {
    const res = await del('k8');
    expect(res.status).toBe(404);
    expect(left('oauth_consent')).toEqual(['k7', 'k8']);
  });

  it('answers 404 for a connection that does not exist', async () => {
    const res = await del('nope');
    expect(res.status).toBe(404);
  });

  it('answers 401 when nobody is signed in, and revokes nothing', async () => {
    const res = await del('k7', {});
    expect(res.status).toBe(401);
    expect(left('oauth_consent')).toEqual(['k7', 'k8']);
  });

  it('answers 403 to a cross-site request', async () => {
    const res = await del('k7', { cookie, 'sec-fetch-site': 'cross-site' });
    expect(res.status).toBe(403);
    expect(left('oauth_consent')).toEqual(['k7', 'k8']);
  });
});
