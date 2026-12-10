import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/api/push/configuration/route';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../helpers/session';

const ORIGIN = 'https://plumbline.test';

let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    VAPID_PUBLIC_KEY: 'public',
    VAPID_SUBJECT: 'mailto:a@b.test',
    VAPID_PRIVATE_KEY: 'private',
  });
  cookie = await signUp(made.raw, 7);
});
afterEach(() => restore());

describe('GET /api/push/configuration', () => {
  it('gives the key a browser subscribes with, privately', async () => {
    const response = await GET(
      new Request(`${ORIGIN}/api/push/configuration`, {
        headers: cookie ? { cookie } : {},
      }),
    );
    expect(await response.json()).toEqual({ vapid_public_key: 'public' });
    expect(response.headers.get('cache-control')).toBe('private, max-age=3600');
  });

  it('refuses nobody signed in', async () => {
    const response = await GET(new Request(`${ORIGIN}/api/push/configuration`));
    expect(response.status).toBe(401);
  });
});
