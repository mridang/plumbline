import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/api/users/self/connections/route';
import { SCOPE_READ, SCOPE_WRITE } from '@/domain/mcp';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import { AUTH_ENV, signedInCookie } from '../../../../../helpers/session';

let restore: () => void;
let cookie: string;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  made.raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (7, 'a@b.com', 'now', 'now'), (8, 'c@d.com', 'now', 'now')",
    )
    .run();
  cookie = await signedInCookie({ id: 7, email: 'a@b.com' });
  await signedInCookie({ id: 8, email: 'c@d.com' });
  const client = made.raw.prepare(
    'INSERT INTO oauth_client (id, client_id, name, redirect_uris) VALUES (?, ?, ?, ?)',
  );
  client.run('c1', 'c1', 'Claude', '[]');
  client.run('c2', 'c2', 'ChatGPT', '[]');
  const consent = made.raw.prepare(
    'INSERT INTO oauth_consent (id, client_id, user_id, scopes, created_at) SELECT ?, ?, id, ?, ? FROM user WHERE app_user_id = ?',
  );
  consent.run(
    'k1',
    'c1',
    JSON.stringify([SCOPE_READ, SCOPE_WRITE]),
    1_772_000_000_000,
    7,
  );
  consent.run('k2', 'c2', JSON.stringify([SCOPE_READ]), 1_773_000_000_000, 7);
  consent.run('k3', 'c1', JSON.stringify([SCOPE_READ]), 1_773_000_000_000, 8);
});

afterEach(() => restore());

const URL = 'https://app.test/api/users/self/connections';

describe('GET /api/users/self/connections', () => {
  it("lists the person's apps, newest first, and nobody else's", async () => {
    const res = await GET(new Request(URL, { headers: { cookie } }));
    const body = await res.json<{ items: { id: string; name: string }[] }>();
    expect(body.items.map((app) => [app.id, app.name])).toEqual([
      ['k2', 'ChatGPT'],
      ['k1', 'Claude'],
    ]);
  });

  it('says what each app may do', async () => {
    const res = await GET(new Request(URL, { headers: { cookie } }));
    const body = await res.json<{ items: { scopes: string[] }[] }>();
    expect(body.items.map((app) => app.scopes)).toEqual([
      [SCOPE_READ],
      [SCOPE_READ, SCOPE_WRITE],
    ]);
  });

  it('is never kept by a shared cache', async () => {
    const res = await GET(new Request(URL, { headers: { cookie } }));
    expect(res.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('answers 401 when nobody is signed in', async () => {
    const res = await GET(new Request(URL));
    expect(res.status).toBe(401);
  });
});
