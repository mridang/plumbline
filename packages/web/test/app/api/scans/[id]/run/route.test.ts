import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { POST, dynamic } from '@/app/api/scans/[id]/run/route';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';

const SECRET = 'route-secret';

let made: ReturnType<typeof sqliteD1>;
let restore: () => void;
/** The bodies the scanner was asked to run. */
let seen: unknown[];

/** A scanner namespace that answers with a stream of its own. */
const streaming = () => ({
  idFromName: (name: string) => name,
  get: () => ({
    fetch: async (request: Request) => {
      seen.push(await request.json());
      return new Response('{"type":"end"}\n', {
        headers: { 'content-type': 'application/x-ndjson' },
      });
    },
  }),
});

/** Install the database with `env` as the Worker's settings. */
function install(env: Readonly<Record<string, unknown>>) {
  restore();
  restore = installCloudflareContext(made.d1, env);
}

beforeEach(() => {
  seen = [];
  made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    SCAN_SECRET: SECRET,
    PROBE: streaming(),
  });
});

afterEach(() => restore());

/** The id of a new scan of example.com. */
async function scanId(): Promise<string> {
  const { id } = await services().scans.issueToken('https://example.com/');
  return id;
}

/** A run of the scan `id`. */
const run = async (id: string) =>
  POST(
    new Request(`https://app.test/api/scans/${id}/run`, { method: 'POST' }),
    { params: Promise.resolve({ id }) },
  );

describe('POST /api/scans/{id}/run', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('has the scanner run the scan’s address and streams its answer', async () => {
    const response = await run(await scanId());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/x-ndjson');
    expect(await response.text()).toBe('{"type":"end"}\n');
    expect(seen).toEqual([{ url: 'https://example.com/' }]);
  });

  it('runs a scan’s checks once: 429 for a second run with the same id', async () => {
    const id = await scanId();
    const first = await run(id);
    expect(first.status).toBe(200);
    const again = await run(id);
    expect(again.status).toBe(429);
    expect(again.headers.get('content-type')).toBe('application/problem+json');
    expect(seen).toHaveLength(1);
  });

  it('answers 404 for a scan id it did not sign, and runs nothing', async () => {
    const response = await run('forged.id');
    expect(response.status).toBe(404);
    expect(seen).toEqual([]);
  });

  it('answers 503 as a problem when there is no scanner', async () => {
    const id = await scanId();
    install({ SCAN_SECRET: SECRET });
    const none = await run(id);
    expect(none.status).toBe(503);
    expect(none.headers.get('content-type')).toBe('application/problem+json');
  });

  it('answers 503 as a problem when the scanner does not answer', async () => {
    const id = await scanId();
    install({
      SCAN_SECRET: SECRET,
      PROBE: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async () => new Response('no', { status: 503 }),
        }),
      },
    });
    const down = await run(id);
    expect(down.status).toBe(503);
  });

  it('answers 503 when the server has no secret', async () => {
    install({ PROBE: streaming() });
    const response = await run('x.y');
    expect(response.status).toBe(503);
  });
});
