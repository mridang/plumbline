import { describe, expect, it } from '@jest/globals';

import { HealthEndpoint } from '@/lib/web/health';
import type { HealthOutcome } from '@/lib/web/health';

/** An endpoint whose database is bound or not, with the app's own outcome if it has one. */
const endpoint = (bound: boolean, outcome?: HealthOutcome) =>
  new HealthEndpoint<object>({
    database: () => bound,
    ...(outcome ? { check: async () => outcome } : {}),
  });

/** A request for `path`. */
const get = (path = '/health', method = 'GET') =>
  new Request(`https://app.test${path}`, { method });

describe('HealthEndpoint.answer', () => {
  it('answers 200 with ok, the database binding and a timestamp', async () => {
    const res = await endpoint(true).answer(get(), {});
    expect(res?.status).toBe(200);
    const body = await res?.json<{ ok: boolean; db: boolean; ts: string }>();
    expect(body?.ok).toBe(true);
    expect(body?.db).toBe(true);
    expect(new Date(body?.ts ?? '').toISOString()).toBe(body?.ts);
  });

  it('is JSON, and never cached', async () => {
    const res = await endpoint(true).answer(get(), {});
    expect(res?.headers.get('content-type')).toBe('application/json');
    expect(res?.headers.get('cache-control')).toBe('no-store');
  });

  it('reports the database as missing, without failing', async () => {
    const res = await endpoint(false).answer(get(), {});
    expect(res?.status).toBe(200);
    expect(await res?.json()).toMatchObject({ db: false });
  });

  it('adds what the app reports about itself to the body', async () => {
    const res = await endpoint(true, {
      ok: true,
      details: { movies: 3 },
    }).answer(get(), {});
    expect(await res?.json()).toMatchObject({ movies: 3 });
  });

  it('answers 503 when the app says it is not healthy, and never caches', async () => {
    const res = await endpoint(true, {
      ok: false,
      details: { stale: true },
    }).answer(get(), {});
    expect(res?.status).toBe(503);
    expect(await res?.json()).toMatchObject({ ok: false, stale: true });
    expect(res?.headers.get('cache-control')).toBe('no-store');
  });

  it('answers a HEAD request with no body', async () => {
    const res = await endpoint(true).answer(get('/health', 'HEAD'), {});
    expect(res?.status).toBe(200);
    expect(await res?.text()).toBe('');
  });

  it('leaves every other path and method to the app', async () => {
    expect(await endpoint(true).answer(get('/healthz'), {})).toBeUndefined();
    expect(
      await endpoint(true).answer(get('/health', 'POST'), {}),
    ).toBeUndefined();
  });
});
