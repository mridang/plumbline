import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET, PATCH, dynamic } from '@/app/api/domains/[id]/route';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../../helpers/session';
import type { DatabaseSync } from 'node:sqlite';

/** Matches a string starting with a quote. */
const STARTS_WITH_QUOTE = /^"/u;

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

/** A request to one domain. */
const call = async (
  method: 'GET' | 'PATCH',
  id: string,
  init: RequestInit = {},
) => {
  const headers = new Headers(init.headers);
  if (cookie) {
    headers.set('cookie', cookie);
  }
  const request = new Request(`${ORIGIN}${services().domains.domainPath(id)}`, {
    method,
    ...init,
    headers,
  });
  const context = { params: Promise.resolve({ id }) };
  return method === 'GET' ? GET(request, context) : PATCH(request, context);
};

/** A merge patch of one domain. */
const patch = async (
  id: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  call('PATCH', id, {
    headers: { 'content-type': 'application/merge-patch+json', ...headers },
    body: JSON.stringify(body),
  });

describe('/api/domains/{id}', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});

describe('GET /api/domains/{id}', () => {
  it('answers the domain with an entity tag', async () => {
    seed(ID, 7, 'example.com');
    const res = await call('GET', ID);
    const body = await res.json<{ host: string }>();
    expect([res.status, body.host, res.headers.get('etag')]).toEqual([
      200,
      'example.com',
      expect.stringMatching(STARTS_WITH_QUOTE),
    ]);
  });

  it('answers 404 for another person’s domain', async () => {
    seed(ID, 8, 'example.com');
    const res = await call('GET', ID);
    expect(res.status).toBe(404);
  });

  it('answers 404 for an id that cannot be a domain', async () => {
    const res = await call('GET', 'nope');
    expect(res.status).toBe(404);
  });

  it('answers 401 when nobody is signed in', async () => {
    cookie = null;
    const res = await call('GET', ID);
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/domains/{id}', () => {
  beforeEach(() => seed(ID, 7, 'example.com'));

  it('chooses the checks that run', async () => {
    const res = await patch(ID, { checks: ['accept-ch'] });
    const body = await res.json<{
      checks: string[];
      all_checks: boolean;
    }>();
    expect([res.status, body.checks, body.all_checks]).toEqual([
      200,
      ['accept-ch'],
      false,
    ]);
  });

  it('keeps the choice', async () => {
    await patch(ID, { checks: ['accept-ch'] });
    const res = await call('GET', ID);
    const body = await res.json<{
      checks: string[];
    }>();
    expect(body.checks).toEqual(['accept-ch']);
  });

  it('goes back to every check for null', async () => {
    await patch(ID, { checks: ['accept-ch'] });
    const res = await patch(ID, { checks: null });
    const body = await res.json<{
      all_checks: boolean;
    }>();
    expect(body.all_checks).toBe(true);
  });

  it('honours an If-Match that still matches', async () => {
    const current = await call('GET', ID);
    const etag = current.headers.get('etag') ?? '';
    const res = await patch(ID, { checks: null }, { 'if-match': etag });
    expect(res.status).toBe(200);
  });

  it('answers 412 for an If-Match that no longer matches', async () => {
    const res = await patch(ID, { checks: null }, { 'if-match': '"stale"' });
    expect(res.status).toBe(412);
  });

  it('answers 400 for checks that do not exist', async () => {
    const res = await patch(ID, { checks: ['nope'] });
    const body = await res.json<{ errors: string[] }>();
    expect([res.status, body.errors]).toEqual([
      400,
      ['checks: "nope" is not a check or a group.'],
    ]);
  });

  it('answers 400 for a change to the host', async () => {
    const res = await patch(ID, { host: 'other.example' });
    expect(res.status).toBe(400);
  });

  it('answers 404 for another person’s domain', async () => {
    seed(OTHER, 8, 'example.com');
    const res = await patch(OTHER, { checks: null });
    expect(res.status).toBe(404);
  });

  it('answers 401 to a PATCH without a session cookie', async () => {
    cookie = null;
    const res = await patch(ID, { checks: null });
    expect(res.status).toBe(401);
  });

  it('answers 403 for a write from another site', async () => {
    const res = await patch(
      ID,
      { checks: null },
      { 'sec-fetch-site': 'cross-site' },
    );
    expect(res.status).toBe(403);
  });
});
