import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET, dynamic } from '@/app/api/domains/route';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../helpers/session';
import type { DatabaseSync } from 'node:sqlite';

const ORIGIN = 'https://plumbline.test';
const ID = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

/** Store a domain for `uid` directly. */
function seed(id: string, uid: number, host: string, created = '2026-01-01') {
  raw
    .prepare(
      'INSERT INTO domains (id, user_id, host, checks, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)',
    )
    .run(id, uid, host, created, created);
}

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
});

afterEach(() => restore());

/** A GET of the collection with the given query. */
const list = async (query = '') =>
  GET(
    new Request(`${ORIGIN}/api/domains${query}`, {
      headers: cookie ? { cookie } : {},
    }),
  );

describe('/api/domains', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});

describe('GET /api/domains', () => {
  it('lists the domains of the person the session cookie names, oldest first', async () => {
    seed(OTHER, 7, 'b.example', '2026-01-02');
    seed(ID, 7, 'a.example', '2026-01-01');
    const res = await list();
    const body = await res.json<{
      items: { host: string }[];
    }>();
    expect(body.items.map((d) => d.host)).toEqual(['a.example', 'b.example']);
  });

  it('shows nobody else’s domains', async () => {
    seed(ID, 8, 'a.example');
    const res = await list();
    const body = await res.json<{ items: unknown[] }>();
    expect(body.items).toEqual([]);
  });

  it('is private to the person', async () => {
    const res = await list();
    expect(res.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('hands out a link to the next page', async () => {
    seed(ID, 7, 'a.example', '2026-01-01');
    seed(OTHER, 7, 'b.example', '2026-01-02');
    const firstPage = await list('?limit=1');
    const first = await firstPage.json<{
      next: string;
    }>();
    const nextPage = await list(new URL(first.next).search);
    const second = await nextPage.json<{
      items: { host: string }[];
    }>();
    expect(second.items.map((d) => d.host)).toEqual(['b.example']);
  });

  it('answers 400 for a limit out of range', async () => {
    const res = await list('?limit=0');
    expect(res.status).toBe(400);
  });

  it('answers 400 for a cursor it did not hand out', async () => {
    const res = await list('?cursor=nope');
    expect(res.status).toBe(400);
  });

  it('answers 401 when nobody is signed in', async () => {
    cookie = null;
    const res = await list();
    expect(res.status).toBe(401);
  });
});
