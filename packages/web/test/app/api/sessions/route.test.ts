import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DELETE } from '@/app/api/sessions/route';
import { getCurrentUser } from '@/domain/shell/session';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../helpers/session';

const URL = 'https://plumbline.test/api/sessions';

let restore: () => void;
let cookie: string;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  made.raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (1, 'a@b.com', 'now', 'now'), (2, 'c@d.com', 'now', 'now')",
    )
    .run();
  cookie = await signedInCookie({ id: 1, email: 'a@b.com' });
});

afterEach(() => restore());

const request = (headers: Record<string, string> = {}) =>
  new Request(URL, { method: 'DELETE', headers });

describe('DELETE /api/sessions', () => {
  it('answers 401 when nobody is signed in', async () => {
    const res = await DELETE(request());
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
  });

  it('answers 403 for a request from another site, and ends nothing', async () => {
    const res = await DELETE(
      request({ cookie, 'sec-fetch-site': 'cross-site' }),
    );
    expect(res.status).toBe(403);
    expect(await getCurrentUser(new Headers({ cookie }))).not.toBeNull();
  });

  it('answers 204 and clears the cookie', async () => {
    const res = await DELETE(request({ cookie }));
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('session_token=;');
  });

  it('ends the session of another device too: its cookie stops working', async () => {
    const otherDevice = await signedInCookie({ id: 1, email: 'a@b.com' });
    expect(
      await getCurrentUser(new Headers({ cookie: otherDevice })),
    ).not.toBeNull();
    await DELETE(request({ cookie }));
    expect(
      await getCurrentUser(new Headers({ cookie: otherDevice })),
    ).toBeNull();
  });

  it("leaves other people's sessions alone", async () => {
    const other = await signedInCookie({ id: 2, email: 'c@d.com' });
    await DELETE(request({ cookie }));
    expect(await getCurrentUser(new Headers({ cookie: other }))).not.toBeNull();
  });
});
