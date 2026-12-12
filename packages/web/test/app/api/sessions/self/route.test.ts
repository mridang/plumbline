import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DELETE } from '@/app/api/sessions/self/route';
import { getCurrentUser } from '@/domain/shell/session';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../../helpers/session';

const URL = 'https://plumbline.test/api/sessions/self';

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

describe('DELETE /api/sessions/self', () => {
  it('answers 403 for a request from another site', async () => {
    const res = await DELETE(
      new Request(URL, {
        method: 'DELETE',
        headers: { cookie, 'sec-fetch-site': 'cross-site' },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('signs this browser out: 204, the cookie cleared and the session gone', async () => {
    const res = await DELETE(
      new Request(URL, { method: 'DELETE', headers: { cookie } }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('session_token=;');
    expect(await getCurrentUser(new Headers({ cookie }))).toBeNull();
  });
});
