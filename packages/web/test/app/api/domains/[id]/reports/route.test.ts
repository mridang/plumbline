import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET, POST, dynamic } from '@/app/api/domains/[id]/reports/route';
import { GET as readReport } from '@/app/api/domains/[id]/reports/[report-id]/route';
import { MAX_REPORT_BYTES } from '@/domain/modules/reports';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../helpers/session';
import type { DatabaseSync } from 'node:sqlite';

const ORIGIN = 'https://plumbline.test';
const DOMAIN = '00000000-0000-4000-8000-000000000001';

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;
/** The Cookie header of another signed-in person. */
let other: string;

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
  other = await signUp(raw, 8);
  raw
    .prepare(
      "INSERT INTO domains (id, user_id, host, created_at, updated_at) VALUES (?, 7, 'example.com', 'now', 'now')",
    )
    .run(DOMAIN);
});

afterEach(() => restore());

const params = (id = DOMAIN) => ({ params: Promise.resolve({ id }) });

/** A GET of the domain's reports with the given query. */
const list = async (query = '', id = DOMAIN) =>
  GET(
    new Request(`${ORIGIN}/api/domains/${id}/reports${query}`, {
      headers: cookie ? { cookie } : {},
    }),
    params(id),
  );

/** A POST of a report body. */
const post = async (
  body: unknown,
  id = DOMAIN,
  headers: Record<string, string> = {},
) =>
  POST(
    new Request(`${ORIGIN}/api/domains/${id}/reports`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    params(id),
  );

/** A GET of one report. */
const read = async (reportId: string, id = DOMAIN) =>
  readReport(
    new Request(`${ORIGIN}${services().reports.reportPath(id, reportId)}`, {
      headers: cookie ? { cookie } : {},
    }),
    { params: Promise.resolve({ id, 'report-id': reportId }) },
  );

const good = {
  url: 'https://example.com/',
  outcomes: [{ id: 'accept-ch', status: 'failed', findings: [] }],
};

describe('/api/domains/{id}/reports', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });
});

describe('GET /api/domains/{id}/reports', () => {
  it('lists the reports newest first', async () => {
    seedReport('r-old', 7, '2026-01-01');
    seedReport('r-new', 7, '2026-01-02');
    const response = await list();
    const body = await response.json<{ items: { id: string }[] }>();
    expect(body.items.map((r) => r.id)).toEqual(['r-new', 'r-old']);
  });

  it('leaves the outcomes out', async () => {
    seedReport('r1', 7, '2026-01-01');
    const response = await list();
    const body = await response.json<{ items: object[] }>();
    expect(body.items[0]).not.toHaveProperty('outcomes');
  });

  it('hands out a link to the next page', async () => {
    seedReport('r-old', 7, '2026-01-01');
    seedReport('r-new', 7, '2026-01-02');
    const firstPage = await list('?limit=1');
    const first = await firstPage.json<{ next: string }>();
    const secondPage = await list(new URL(first.next).search);
    const second = await secondPage.json<{
      items: { id: string }[];
    }>();
    expect(second.items.map((r) => r.id)).toEqual(['r-old']);
  });

  it('hands out no next link on the last page', async () => {
    seedReport('r1', 7, '2026-01-01');
    const response = await list('?limit=1');
    const body = await response.json<object>();
    expect(body).not.toHaveProperty('next');
  });

  it('answers 400 for a cursor it did not hand out', async () => {
    const response = await list('?cursor=nope');
    expect(response.status).toBe(400);
  });

  it('answers 400 for a limit out of range', async () => {
    const response = await list('?limit=1000');
    expect(response.status).toBe(400);
  });

  it('answers 404 for another person’s domain', async () => {
    cookie = other;
    const response = await list();
    expect(response.status).toBe(404);
  });

  it('answers 404 for an id that cannot be a domain', async () => {
    const response = await list('', 'nope');
    expect(response.status).toBe(404);
  });

  it('answers 401 when nobody is signed in', async () => {
    cookie = null;
    const response = await list();
    expect(response.status).toBe(401);
  });
});

describe('POST /api/domains/{id}/reports and the five-minute limit', () => {
  it('refuses a second report within five minutes with 429 and when to try again', async () => {
    const created = await post(good);
    expect(created.status).toBe(201);
    const refused = await post(good);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    const wait = Number(refused.headers.get('retry-after'));
    expect(wait).toBeGreaterThan(290);
    expect(wait).toBeLessThanOrEqual(300);
    const body = await refused.json<{ detail: string }>();
    expect(body.detail).toContain('try again in');
  });

  it('allows another report once five minutes have passed, and keeps only the refused one out', async () => {
    seedReport('r-old', 7, new Date(Date.now() - 301_000).toISOString());
    const created = await post(good);
    expect(created.status).toBe(201);
    const refused = await post(good);
    expect(refused.status).toBe(429);
    const listed = await list();
    const body = await listed.json<{ items: unknown[] }>();
    expect(body.items).toHaveLength(2);
  });

  it('counts each domain on its own', async () => {
    const secondDomain = '00000000-0000-4000-8000-000000000002';
    raw
      .prepare(
        "INSERT INTO domains (id, user_id, host, created_at, updated_at) VALUES (?, 7, 'other.com', 'now', 'now')",
      )
      .run(secondDomain);
    const first = await post(good);
    expect(first.status).toBe(201);
    const second = await post(
      { ...good, url: 'https://other.com/' },
      secondDomain,
    );
    expect(second.status).toBe(201);
  });

  it('records the commit the site was last known to be at', async () => {
    raw
      .prepare(
        "INSERT INTO suite_runs (user_id, host, repo, sha, status, ran_at, findings) VALUES (7, 'example.com', 'a/b', 'cafe123', 200, 'now', '[]')",
      )
      .run();
    const response = await post(good);
    expect(response.status).toBe(201);
    expect(raw.prepare('SELECT sha FROM reports').get()).toEqual({
      sha: 'cafe123',
    });
  });

  it('records no commit when the site has had no server run', async () => {
    const response = await post(good);
    expect(response.status).toBe(201);
    expect(raw.prepare('SELECT sha FROM reports').get()).toEqual({ sha: null });
  });
});

describe('POST /api/domains/{id}/reports', () => {
  it('saves the report with 201 and its address', async () => {
    const res = await post(good);
    const body = await res.json<{ id: string }>();
    expect([res.status, res.headers.get('location')]).toEqual([
      201,
      `${ORIGIN}${services().reports.reportPath(DOMAIN, body.id)}`,
    ]);
  });

  it('counts the outcomes itself', async () => {
    const response = await post(good);
    const body = await response.json<{ failed: number }>();
    expect(body.failed).toBe(1);
  });

  it('names each check in the answer', async () => {
    const response = await post(good);
    const body = await response.json<{
      outcomes: { name: string }[];
    }>();
    expect(typeof body.outcomes[0]?.name).toBe('string');
  });

  it('keeps the report', async () => {
    const created = await post(good);
    const body = await created.json<{ id: string }>();
    const response = await read(body.id);
    expect(response.status).toBe(200);
  });

  it('answers 400 with the reasons for a report that is not well formed', async () => {
    const res = await post({ ...good, url: 'https://elsewhere.example/' });
    const body = await res.json<{ errors: string[] }>();
    expect([res.status, body.errors]).toEqual([
      400,
      ['url: must be an http or https address on example.com.'],
    ]);
  });

  it('answers 400 for a body that is not an object', async () => {
    const response = await post('"text"');
    expect(response.status).toBe(400);
  });

  it('answers 413 for a report over the size limit', async () => {
    const huge = { ...good, padding: 'x'.repeat(MAX_REPORT_BYTES) };
    const response = await post(huge);
    expect(response.status).toBe(413);
  });

  it('answers 404 for another person’s domain', async () => {
    cookie = other;
    const response = await post(good);
    expect(response.status).toBe(404);
  });

  it('answers 403 for a write from another site', async () => {
    const response = await post(good, DOMAIN, {
      'sec-fetch-site': 'cross-site',
    });
    expect(response.status).toBe(403);
  });

  it('answers 401 when nobody is signed in', async () => {
    cookie = null;
    const response = await post(good);
    expect(response.status).toBe(401);
  });
});
