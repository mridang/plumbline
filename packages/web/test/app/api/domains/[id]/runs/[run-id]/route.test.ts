import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET, dynamic } from '@/app/api/domains/[id]/runs/[run-id]/route';
import { APP_MIGRATIONS } from '../../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../../helpers/session';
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

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  cookie = await signUp(raw, 7);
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

const read = async (runId: string, id = DOMAIN) =>
  GET(
    new Request(`${ORIGIN}/api/domains/${id}/runs/${runId}`, {
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ id, 'run-id': runId }) },
  );

describe('/api/domains/{id}/runs/{run_id}', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});

describe('GET /api/domains/{id}/runs/{run_id}', () => {
  it('reads a manual run with every outcome named', async () => {
    const response = await read(REPORT);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: REPORT,
      kind: 'manual',
      url: 'https://example.com/',
      outcomes: [
        { id: 'accept-ch', name: expect.any(String), status: 'passed' },
      ],
    });
  });

  it('reads a server run by its s id', async () => {
    seedRun('2026-01-01T12:00:00.000Z');
    const response = await read('s1');
    expect(await response.json()).toMatchObject({
      id: 's1',
      kind: 'scheduled',
      sha: 'def5678',
      url: 'https://example.com/',
    });
  });

  it('answers 404 for a run with no outcomes kept, one that is not there and an id that is not one', async () => {
    seedRun('2026-01-01T12:00:00.000Z', null);
    const first = await read('s1');
    expect(first.status).toBe(404);
    const second = await read('s77');
    expect(second.status).toBe(404);
    const third = await read('nope');
    expect(third.status).toBe(404);
    const otherDomain = await read(
      REPORT,
      '00000000-0000-4000-8000-000000000002',
    );
    expect(otherDomain.status).toBe(404);
  });

  it('answers 401 without a session', async () => {
    cookie = null;
    const response = await read(REPORT);
    expect(response.status).toBe(401);
  });
});
