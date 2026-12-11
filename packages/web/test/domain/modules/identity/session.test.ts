import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signedInCookie } from '../../../helpers/session';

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
    const found = await services().identity.signedIn(headers);
    expect(found?.uid).toBe(7);
    expect(typeof found?.authUserId).toBe('string');
  });

  it('is null with no cookie', async () => {
    expect(await services().identity.signedIn(new Headers())).toBeNull();
  });

  it('is null for a session ended elsewhere, when asked to confirm it', async () => {
    await services().identity.instance.api.revokeSessions({ headers });
    expect(await services().identity.signedIn(headers, true)).toBeNull();
  });
});

describe('currentUser', () => {
  it('is the person’s record', async () => {
    const user = await services().identity.currentUser(headers);
    expect(user?.email).toBe('a@b.com');
  });

  it('is null with no cookie', async () => {
    expect(await services().identity.currentUser(new Headers())).toBeNull();
  });
});
