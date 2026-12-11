import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { POST, dynamic } from '@/app/api/scans/route';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';

const SECRET = 'route-secret';

let made: ReturnType<typeof sqliteD1>;
let restore: () => void;

/** Install the database with `env` as the Worker's settings. */
function install(env: Readonly<Record<string, unknown>>) {
  restore();
  restore = installCloudflareContext(made.d1, env);
}

beforeEach(() => {
  made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SCAN_SECRET: SECRET });
});

afterEach(() => restore());

/** A POST to `/api/scans` with `body`. */
function post(body: unknown, type = 'application/json'): Request {
  return new Request('https://app.test/api/scans', {
    method: 'POST',
    headers: { 'Content-Type': type },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/scans', () => {
  it('is never prerendered', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('starts a scan signed with the app secret: 201, its id and where it lives', async () => {
    const response = await POST(post({ url: 'Example.com/a#top' }));
    expect(response.status).toBe(201);
    const body = await response.json<Record<string, string>>();
    expect(body['url']).toBe('https://example.com/a');
    expect(Number.isNaN(Date.parse(body['expires_at'] ?? ''))).toBe(false);
    expect(response.headers.get('location')).toBe(
      `https://app.test/api/scans/${body['id']}`,
    );
  });

  it.each([
    ['not JSON', 'url=example.com', 'text/plain', 415],
    ['not an object', '"example.com"', 'application/json', 400],
  ])('refuses a body that is %s', async (_label, body, type, status) => {
    const response = await POST(post(body, type));
    expect(response.status).toBe(status);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
  });

  it('refuses a scan with no address, naming the field', async () => {
    const response = await POST(post({}));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      detail: 'Say which site to scan.',
      errors: ['url: must be a string'],
    });
  });

  it('refuses an address that is not a public site', async () => {
    const response = await POST(post({ url: 'localhost' }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      detail: 'Only public domains can be scanned.',
      errors: ['url: Only public domains can be scanned.'],
    });
  });

  it('scans the canonical form of the address', async () => {
    const response = await POST(
      post({ url: 'example.com.//a?utm_source=x&b=1' }),
    );
    const body = await response.json<{ url: string }>();
    expect(body.url).toBe('https://example.com/a?b=1');
  });

  it('refuses a second scan of a page within five minutes, with 429 and Retry-After', async () => {
    await POST(post({ url: 'example.com/page' }));
    const again = await POST(post({ url: 'https://EXAMPLE.com/page#x' }));
    expect(again.status).toBe(429);
    expect(Number(again.headers.get('retry-after'))).toBeGreaterThan(290);
    expect(again.headers.get('content-type')).toBe('application/problem+json');
    expect(await again.json()).toMatchObject({
      type: '/problems/rate-limited',
    });
  });

  it('does not count a scan that could not be signed', async () => {
    install({});
    await POST(post({ url: 'example.com' }));
    install({ SCAN_SECRET: SECRET });
    const signed = await POST(post({ url: 'example.com' }));
    expect(signed.status).toBe(201);
  });

  it('answers 503 when the server has no secret to sign with', async () => {
    install({});
    const response = await POST(post({ url: 'example.com' }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      type: '/problems/not-configured',
    });
  });
});
