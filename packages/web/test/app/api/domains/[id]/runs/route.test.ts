import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET, dynamic } from '@/app/api/domains/[id]/runs/route';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../helpers/session';
import type { DatabaseSync } from 'node:sqlite';

const ORIGIN = 'https://plumbline.test';
const DOMAIN = '00000000-0000-4000-8000-000000000001';
const REPORT = '00000000-0000-4000-8000-0000000000aa';
const OUTCOMES = JSON.stringify([
  { id: 'accept-ch', status: 'passed', findings: [] },
]);

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;
/** The Cookie header of another signed-in person. */
let other: string;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  cookie = await signUp(raw, 7);
  other = await signUp(raw, 8);
  raw
    .prepare(
      "INSERT INTO domains (id, user_id, host, created_at, updated_at) VALUES (?, 7, 'example.com', 'now', 'now')",
    )
    .run(DOMAIN);
  raw
    .prepare(
      "INSERT INTO reports (id, domain_id, user_id, url, passed, warned, failed, skipped, outcomes, created_at, sha) VALUES (?, ?, 7, 'https://example.com/', 5, 1, 0, 0, ?, '2026-01-01T10:00:00.000Z', 'abc1234')",
    )
    .run(REPORT, DOMAIN, OUTCOMES);
});

afterEach(() => restore());

/** Store a server run of the host. */
function seedRun(ranAt: string, outcomes: string | null = OUTCOMES) {
  raw
    .prepare(
      "INSERT INTO suite_runs (user_id, host, repo, sha, status, ran_at, findings, kind, passed, warned, failed, skipped, outcomes) VALUES (7, 'example.com', 'a/b', 'def5678', 200, ?, '[]', 'scheduled', 9, 2, 1, 0, ?)",
    )
    .run(ranAt, outcomes);
}

const list = async (query = '', id = DOMAIN) =>
  GET(
    new Request(`${ORIGIN}/api/domains/${id}/runs${query}`, {
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ id }) },
  );

describe('/api/domains/{id}/runs', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});

describe('GET /api/domains/{id}/runs', () => {
  it('lists manual and server runs together, newest first, in snake_case, privately', async () => {
    seedRun('2026-01-01T12:00:00.000Z');
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-cache');
    const body = await response.json<{ items: unknown[] }>();
    expect(body.items).toEqual([
      {
        id: 's1',
        kind: 'scheduled',
        ran_at: '2026-01-01T12:00:00.000Z',
        sha: 'def5678',
        passed: 9,
        warned: 2,
        failed: 1,
        skipped: 0,
        openable: true,
      },
      {
        id: REPORT,
        kind: 'manual',
        ran_at: '2026-01-01T10:00:00.000Z',
        sha: 'abc1234',
        passed: 5,
        warned: 1,
        failed: 0,
        skipped: 0,
        openable: true,
      },
    ]);
  });

  it('pages with a cursor and ends with no next link', async () => {
    seedRun('2026-01-01T12:00:00.000Z');
    seedRun('2026-01-01T11:00:00.000Z');
    const firstPage = await list('?limit=2');
    const first = await firstPage.json<{
      items: { id: string }[];
      next?: string;
    }>();
    expect(first.items.map((r) => r.id)).toEqual(['s1', 's2']);
    expect(first.next).toEqual(expect.any(String));
    const secondPage = await list(new URL(first.next ?? '').search);
    const second = await secondPage.json<{ items: { id: string }[] }>();
    expect(second.items.map((r) => r.id)).toEqual([REPORT]);
    expect(second).not.toHaveProperty('next');
  });

  it('answers 400 for a cursor it did not hand out and a limit out of range', async () => {
    const badCursor = await list('?cursor=nope');
    expect(badCursor.status).toBe(400);
    const badLimit = await list('?limit=0');
    expect(badLimit.status).toBe(400);
  });

  it('answers 404 for a domain that is not the caller’s or not an id, 401 without a session', async () => {
    const otherDomain = await list('', '00000000-0000-4000-8000-000000000002');
    expect(otherDomain.status).toBe(404);
    const notAnId = await list('', 'nope');
    expect(notAnId.status).toBe(404);
    cookie = other;
    const otherPerson = await list();
    expect(otherPerson.status).toBe(404);
    cookie = null;
    const refused = await list();
    expect(refused.status).toBe(401);
    expect(refused.headers.get('content-type')).toBe(
      'application/problem+json',
    );
  });
});
