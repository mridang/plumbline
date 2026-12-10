import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET, dynamic } from '@/app/api/domains/[id]/reports/[report-id]/route';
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

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

/** Store a report of the domain directly. */
function seedReport(id: string, uid: number, created: string) {
  raw
    .prepare(
      "INSERT INTO reports (id, domain_id, user_id, url, passed, warned, failed, skipped, outcomes, created_at) VALUES (?, ?, ?, 'https://example.com/', 1, 0, 0, 0, ?, ?)",
    )
    .run(
      id,
      DOMAIN,
      uid,
      JSON.stringify([{ id: 'accept-ch', status: 'passed', findings: [] }]),
      created,
    );
}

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
});

afterEach(() => restore());

/** A GET of one report. */
const read = async (reportId: string, id = DOMAIN) =>
  GET(
    new Request(`${ORIGIN}/api/domains/${id}/reports/${reportId}`, {
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ id, 'report-id': reportId }) },
  );

describe('/api/domains/{id}/reports/{report_id}', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});

describe('GET /api/domains/{id}/reports/{report_id}', () => {
  it('answers the report with its outcomes', async () => {
    seedReport(REPORT, 7, '2026-01-01');
    const res = await read(REPORT);
    const body = await res.json<{ outcomes: { id: string }[] }>();
    expect([res.status, body.outcomes.map((o) => o.id)]).toEqual([
      200,
      ['accept-ch'],
    ]);
  });

  it('is private to the person', async () => {
    seedReport(REPORT, 7, '2026-01-01');
    const response = await read(REPORT);
    expect(response.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('answers 404 for another person’s report', async () => {
    seedReport(REPORT, 8, '2026-01-01');
    const response = await read(REPORT);
    expect(response.status).toBe(404);
  });

  it('answers 404 for an id that cannot be a report', async () => {
    const response = await read('latest');
    expect(response.status).toBe(404);
  });

  it('answers 404 for a domain id that cannot be one', async () => {
    seedReport(REPORT, 7, '2026-01-01');
    const response = await read(REPORT, 'nope');
    expect(response.status).toBe(404);
  });

  it('answers 401 when nobody is signed in', async () => {
    cookie = null;
    const response = await read(REPORT);
    expect(response.status).toBe(401);
  });
});
