import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../../helpers/session';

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
  new Request('https://plumbline.test/x', { method: 'DELETE', headers: init });

describe('crossSiteRefusal', () => {
  it('lets a request from our own pages through', () => {
    expect(
      services().identity.crossSiteRefusal(
        request({ 'sec-fetch-site': 'same-origin' }),
      ),
    ).toBeUndefined();
    expect(services().identity.crossSiteRefusal(request())).toBeUndefined();
  });

  it('refuses one from another site with a 403 problem document', async () => {
    const res = services().identity.crossSiteRefusal(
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
    const caller = await services().identity.requireSignedIn(
      request({ cookie }),
    );
    expect(caller.ok && caller.user.email).toBe('a@b.com');
  });

  it('answers 401 when nobody is signed in', async () => {
    const caller = await services().identity.requireSignedIn(request());
    expect(!caller.ok && caller.response.status).toBe(401);
  });

  it('answers 403 before anything else for a request from another site', async () => {
    const caller = await services().identity.requireSignedIn(
      request({ cookie, 'sec-fetch-site': 'cross-site' }),
    );
    expect(!caller.ok && caller.response.status).toBe(403);
  });
});
