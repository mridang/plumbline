import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { POST } from '@/app/api/users/self/push/subscriptions/route';
import { SubscriptionIds } from '@/lib/push';

import { APP_MIGRATIONS } from '../../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../../helpers/session';
import { HTTP_SCHEME } from '../../../../../../helpers/data.js';
import type { DatabaseSync } from 'node:sqlite';

/** Works out the id a subscription has in a path. */
const ids = new SubscriptionIds();

const ORIGIN = 'https://plumbline.test';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
const GOOD = { endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } };

let raw: DatabaseSync;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

/** Install a database and an environment; `vapid` turns notifications on. */
async function install(vapid: boolean) {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    VAPID_PUBLIC_KEY: 'public',
    VAPID_SUBJECT: 'mailto:a@b.test',
    ...(vapid ? { VAPID_PRIVATE_KEY: 'private' } : {}),
  });
  cookie = await signUp(raw, 7);
}

beforeEach(async () => {
  await install(true);
});
afterEach(() => restore());

const owners = () =>
  raw.prepare('SELECT endpoint, user_id FROM push_subscriptions').all();

const post = async (body: unknown, as: string | null = cookie) =>
  POST(
    new Request(`${ORIGIN}/api/users/self/push/subscriptions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(as ? { cookie: as } : {}),
      },
      body: JSON.stringify(body),
    }),
  );

describe('POST /api/users/self/push/subscriptions', () => {
  it('registers a subscription for the person, then answers 200 for the same one', async () => {
    const first = await post(GOOD);
    expect(first.status).toBe(201);
    const id = await ids.idFor(ENDPOINT);
    expect(first.headers.get('location')).toBe(
      `${ORIGIN}/api/users/self/push/subscriptions/${id}`,
    );
    const again = await post(GOOD);
    expect(again.status).toBe(200);
    expect(owners()).toEqual([{ endpoint: ENDPOINT, user_id: 7 }]);
  });

  it("refuses a field it does not know, such as the browser's own expirationTime", async () => {
    const res = await post({ ...GOOD, expirationTime: null });
    expect(res.status).toBe(400);
    expect(owners()).toEqual([]);
  });

  it.each([
    [
      {
        endpoint: `${HTTP_SCHEME}push.test/x`,
        keys: { p256dh: 'p', auth: 'a' },
      },
    ],
    [{ endpoint: ENDPOINT, keys: { auth: 'a' } }],
    [{ endpoint: ENDPOINT, keys: { p256dh: 'p' } }],
    [{ keys: { p256dh: 'p', auth: 'a' } }],
  ])('refuses %j', async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(owners()).toEqual([]);
  });

  it('refuses nobody signed in', async () => {
    const res = await post(GOOD, null);
    expect(res.status).toBe(401);
  });
});
