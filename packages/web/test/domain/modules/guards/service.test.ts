import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../helpers/session';
import type { Auth } from '@/domain/modules/guards';
import type { DatabaseSync } from 'node:sqlite';

describe('ApiAuth', () => {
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
        services().guards.api.requireLiveUid(call),
    ],
    [
      'requireUser',
      async (call: Request): Promise<Auth<unknown>> =>
        services().guards.api.requireUser(call),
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
      const live = await services().guards.api.requireLiveUid(get);
      const user = await services().guards.api.requireUser(get);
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
});

describe('RequestGuard', () => {
  let restore: () => void;
  let cookie: string;

  beforeEach(async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    restore = installCloudflareContext(made.d1, AUTH_ENV);
    made.raw
      .prepare(
        "INSERT INTO users (id, email, created_at, updated_at) VALUES (1, 'a@b.com', 'now', 'now')",
      )
      .run();
    cookie = await signedInCookie({ id: 1, email: 'a@b.com' });
  });

  afterEach(() => restore());

  const request = (init: Readonly<Record<string, string>> = {}) =>
    new Request('https://plumbline.test/x', {
      method: 'DELETE',
      headers: init,
    });

  describe('crossSiteRefusal', () => {
    it('lets a request from our own pages through', () => {
      expect(
        services().guards.request.crossSiteRefusal(
          request({ 'sec-fetch-site': 'same-origin' }),
        ),
      ).toBeUndefined();
      expect(
        services().guards.request.crossSiteRefusal(request()),
      ).toBeUndefined();
    });

    it('refuses one from another site with a 403 problem document', async () => {
      const res = services().guards.request.crossSiteRefusal(
        request({ 'sec-fetch-site': 'cross-site' }),
      );
      expect(res?.status).toBe(403);
      expect(res?.headers.get('content-type')).toBe('application/problem+json');
      expect(res?.headers.get('cache-control')).toBe('no-store');
      expect(await res?.json()).toEqual({
        type: '/problems/forbidden',
        title: 'Forbidden',
        status: 403,
        detail: 'Cross-site requests are not allowed.',
      });
    });
  });

  describe('requireSignedIn', () => {
    it('gives the signed-in person', async () => {
      const caller = await services().guards.request.requireSignedIn(
        request({ cookie }),
      );
      expect(caller.ok && caller.user.email).toBe('a@b.com');
    });

    it('answers 401 when nobody is signed in', async () => {
      const caller = await services().guards.request.requireSignedIn(request());
      expect(!caller.ok && caller.response.status).toBe(401);
    });

    it('answers 403 before anything else for a request from another site', async () => {
      const caller = await services().guards.request.requireSignedIn(
        request({ cookie, 'sec-fetch-site': 'cross-site' }),
      );
      expect(!caller.ok && caller.response.status).toBe(403);
    });
  });
});

describe('SessionService', () => {
  let restore: () => void;
  let headers: Headers;

  beforeEach(async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    restore = installCloudflareContext(made.d1, AUTH_ENV);
    made.raw
      .prepare(
        "INSERT INTO users (id, email, created_at, updated_at) VALUES (7, 'a@b.com', 'now', 'now')",
      )
      .run();
    headers = new Headers({
      cookie: await signedInCookie({ id: 7, email: 'a@b.com' }),
    });
  });

  afterEach(() => restore());

  describe('signedIn', () => {
    it('gives the app’s id and Better Auth’s id for the person behind the cookie', async () => {
      const found = await services().guards.sessions.signedIn(headers);
      expect(found?.uid).toBe(7);
      expect(typeof found?.authUserId).toBe('string');
    });

    it('is null with no cookie', async () => {
      expect(
        await services().guards.sessions.signedIn(new Headers()),
      ).toBeNull();
    });

    it('is null for a session ended elsewhere, when asked to confirm it', async () => {
      await services().identity.instance.api.revokeSessions({ headers });
      expect(
        await services().guards.sessions.signedIn(headers, true),
      ).toBeNull();
    });
  });

  describe('currentUser', () => {
    it('is the person’s record', async () => {
      const user = await services().guards.sessions.currentUser(headers);
      expect(user?.email).toBe('a@b.com');
    });

    it('is null with no cookie', async () => {
      expect(
        await services().guards.sessions.currentUser(new Headers()),
      ).toBeNull();
    });
  });
});
