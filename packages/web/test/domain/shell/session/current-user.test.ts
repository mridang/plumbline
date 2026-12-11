import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';

import {
  getCurrentUser,
  getLiveSessionUid,
  getSessionUid,
} from '@/domain/shell/session/current-user';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../helpers/session';

let restore: () => void;
let headers: Headers;
let raw: ReturnType<typeof sqliteD1>['raw'];

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  raw
    .prepare(
      "INSERT INTO users (id, email, created_at, updated_at) VALUES (7, 'a@b.com', 'now', 'now')",
    )
    .run();
  headers = new Headers({
    cookie: await signedInCookie({ id: 7, email: 'a@b.com' }),
  });
});

afterEach(() => restore());

describe('getCurrentUser', () => {
  it('is the person behind the session cookie', async () => {
    const user = await getCurrentUser(headers);
    expect(user?.email).toBe('a@b.com');
  });

  it('is null with no cookie', async () => {
    expect(await getCurrentUser(new Headers())).toBeNull();
  });

  it('is null once the session has been ended everywhere', async () => {
    await services().identity.instance.api.revokeSessions({ headers });
    expect(await getCurrentUser(headers)).toBeNull();
  });
});

describe('getSessionUid and getLiveSessionUid', () => {
  it('give the id of the signed-in person', async () => {
    expect(await getSessionUid(headers)).toBe(7);
    expect(await getLiveSessionUid(headers)).toBe(7);
  });

  it('give null with no cookie', async () => {
    expect(await getSessionUid(new Headers())).toBeNull();
    expect(await getLiveSessionUid(new Headers())).toBeNull();
  });

  it('refuse a session that was ended, when asked to confirm it', async () => {
    await services().identity.instance.api.revokeSessions({ headers });
    expect(await getLiveSessionUid(headers)).toBeNull();
  });
});
