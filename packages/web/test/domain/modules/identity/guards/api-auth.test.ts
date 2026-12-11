import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../../helpers/session';
import type { Auth } from '@/domain/modules/identity/guards/api-auth';
import type { DatabaseSync } from 'node:sqlite';

const ORIGIN = 'https://app.test';

let raw: DatabaseSync;
let restore: () => void;
/** The caller's session cookie, or null for a signed-out caller. */
let cookie: string | null;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (1, 'a@b.com', '2026-01-01', '2026-01-01')",
    )
    .run();
  cookie = await signedInCookie({ id: 1, email: 'a@b.com' });
});

afterEach(() => restore());

/** A request with the given method and headers, carrying the current cookie. */
const request = (method: string, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/thing`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...headers },
  });

/** The status of a failed outcome, or 'ok'. */
async function statusOf(outcome: Auth<unknown>): Promise<number | 'ok'> {
  return outcome.ok ? 'ok' : outcome.response.status;
}

const gates = [
  [
    'requireLiveUid',
    async (call: Request): Promise<Auth<unknown>> =>
      services().identity.requireLiveUid(call),
  ],
  [
    'requireUser',
    async (call: Request): Promise<Auth<unknown>> =>
      services().identity.requireUser(call),
  ],
] as const;

describe.each(gates)('%s and the cross-site check', (_name, gate) => {
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'refuses a cross-site %s',
    async (method) => {
      const outcome = await gate(
        request(method, { 'sec-fetch-site': 'cross-site' }),
      );
      expect(!outcome.ok && outcome.response.status).toBe(403);
    },
  );

  it('refuses a same-site (not same-origin) write', async () => {
    const outcome = await gate(
      request('POST', { 'sec-fetch-site': 'same-site' }),
    );
    expect(!outcome.ok && outcome.response.status).toBe(403);
  });

  it('lets a same-origin write through', async () => {
    const outcome = await gate(
      request('POST', { 'sec-fetch-site': 'same-origin' }),
    );
    expect(outcome.ok).toBe(true);
  });

  it('refuses a write with no Fetch Metadata and a foreign Origin', async () => {
    const outcome = await gate(
      request('POST', { origin: 'https://evil.example' }),
    );
    expect(!outcome.ok && outcome.response.status).toBe(403);
  });

  it('lets a write with no Fetch Metadata and our own Origin through', async () => {
    const outcome = await gate(request('POST', { origin: ORIGIN }));
    expect(outcome.ok).toBe(true);
  });

  it('lets a write with neither header through (not a browser)', async () => {
    const outcome = await gate(request('POST'));
    expect(outcome.ok).toBe(true);
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])(
    'does not check where a %s came from',
    async (method) => {
      const outcome = await gate(
        request(method, { 'sec-fetch-site': 'cross-site' }),
      );
      expect(outcome.ok).toBe(true);
    },
  );

  it('answers 403 before 401, so a forged request learns nothing about the session', async () => {
    cookie = null;
    const outcome = await gate(
      request('POST', { 'sec-fetch-site': 'cross-site' }),
    );
    expect(!outcome.ok && outcome.response.status).toBe(403);
  });

  it('answers 401 with a problem document when nobody is signed in', async () => {
    cookie = null;
    const outcome = await gate(request('GET'));
    expect(await statusOf(outcome)).toBe(401);
    expect(!outcome.ok && outcome.response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
  });
});

describe('what each gate returns', () => {
  it('requireLiveUid gives the user id; requireUser the record', async () => {
    const get = request('GET');
    const live = await services().identity.requireLiveUid(get);
    const user = await services().identity.requireUser(get);
    expect(live.ok && live.value).toBe(1);
    expect(user.ok && user.value.email).toBe('a@b.com');
  });
});

describe('a session that has been ended', () => {
  beforeEach(async () => {
    await services().identity.instance.api.revokeSessions({
      headers: new Headers({ cookie: cookie ?? '' }),
    });
  });

  it.each(gates)('is refused by %s', async (_name, gate) => {
    expect(await statusOf(await gate(request('GET')))).toBe(401);
  });
});

describe('a cookie whose account has been deleted', () => {
  beforeEach(() => {
    raw.prepare('DELETE FROM session').run();
    raw.prepare('DELETE FROM users WHERE id = 1').run();
  });

  it.each(gates)('gets 401 from %s', async (_name, gate) => {
    expect(await statusOf(await gate(request('GET')))).toBe(401);
  });
});
