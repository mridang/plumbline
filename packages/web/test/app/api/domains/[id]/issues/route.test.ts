import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/api/domains/[id]/issues/route';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../helpers/session';
import type { DatabaseSync } from 'node:sqlite';

const ORIGIN = 'https://plumbline.test';
const DOMAIN = '00000000-0000-4000-8000-000000000001';
const NO_REPO = '00000000-0000-4000-8000-000000000002';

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
      "INSERT INTO domains (id, user_id, host, repo, created_at, updated_at) VALUES (?, 7, 'x.test', 'a/b', 'now', 'now')",
    )
    .run(DOMAIN);
  raw
    .prepare(
      "INSERT INTO domains (id, user_id, host, created_at, updated_at) VALUES (?, 7, 'y.test', 'now', 'now')",
    )
    .run(NO_REPO);
  raw
    .prepare(
      "INSERT INTO suite_issue_history (repo, host, number, state, opened_at, checks) VALUES ('a/b', 'x.test', 3, 'open', '2026-01-02T00:00:00.000Z', '[\"csp\"]'), ('a/b', 'x.test', 2, 'fixed', '2026-01-01T00:00:00.000Z', '[\"hsts\"]'), ('a/b', 'x.test', 1, 'deleted', '2025-12-01T00:00:00.000Z', '[]')",
    )
    .run();
});

afterEach(() => restore());

const list = async (id = DOMAIN, as: string | null = cookie) =>
  GET(
    new Request(`${ORIGIN}/api/domains/${id}/issues`, {
      headers: as ? { cookie: as } : {},
    }),
    { params: Promise.resolve({ id }) },
  );

describe('GET /api/domains/{id}/issues', () => {
  it('lists the issues of the site, newest first, privately, leaving out deleted ones', async () => {
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-cache');
    expect(await response.json()).toEqual({
      self: `${ORIGIN}/api/domains/${DOMAIN}/issues`,
      items: [
        {
          number: 3,
          state: 'open',
          opened_at: '2026-01-02T00:00:00.000Z',
          checks: ['csp'],
        },
        {
          number: 2,
          state: 'fixed',
          opened_at: '2026-01-01T00:00:00.000Z',
          checks: ['hsts'],
        },
      ],
    });
  });

  it('lists none for a domain no repository serves', async () => {
    const response = await list(NO_REPO);
    expect(await response.json()).toMatchObject({ items: [] });
  });

  it('answers 404 as a problem for a domain that is not the caller’s or does not exist', async () => {
    const response = await list(DOMAIN, other);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    const malformed = await list('not-an-id');
    expect(malformed.status).toBe(404);
  });

  it('answers 401 without a session', async () => {
    const response = await list(DOMAIN, null);
    expect(response.status).toBe(401);
  });
});
