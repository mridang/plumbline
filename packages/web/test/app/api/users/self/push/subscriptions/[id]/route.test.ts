import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { DELETE } from '@/app/api/users/self/push/subscriptions/[id]/route';
import { POST } from '@/app/api/users/self/push/subscriptions/route';
import { SubscriptionIds } from '@/lib/push';

import { APP_MIGRATIONS } from '../../../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../../../helpers/session';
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
/** The Cookie header of another signed-in person. */
let other: string;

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
  other = await signUp(raw, 8);
}

beforeEach(async () => {
  await install(true);
});
afterEach(() => restore());

const owners = () =>
  raw.prepare('SELECT endpoint, user_id FROM push_subscriptions').all();

const post = async (body: unknown) =>
  POST(
    new Request(`${ORIGIN}/api/users/self/push/subscriptions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookie ?? '' },
      body: JSON.stringify(body),
    }),
  );

describe('DELETE /api/users/self/push/subscriptions/{id}', () => {
  const remove = async (id: string, as: string | null = cookie) =>
    DELETE(
      new Request(`${ORIGIN}/api/users/self/push/subscriptions/${id}`, {
        method: 'DELETE',
        headers: as ? { cookie: as } : {},
      }),
      { params: Promise.resolve({ id }) },
    );

  it('forgets the person’s own subscription', async () => {
    await post(GOOD);
    const res = await remove(await ids.idFor(ENDPOINT));
    expect(res.status).toBe(204);
    expect(owners()).toEqual([]);
  });

  it('cannot forget someone else’s, and says it is not there', async () => {
    await post(GOOD);
    const res = await remove(await ids.idFor(ENDPOINT), other);
    expect(res.status).toBe(404);
    expect(owners()).toHaveLength(1);
  });

  it('answers 404 for an id that is not one', async () => {
    const res = await remove('nope');
    expect(res.status).toBe(404);
  });

  it('refuses nobody signed in', async () => {
    const res = await remove(await ids.idFor(ENDPOINT), null);
    expect(res.status).toBe(401);
  });
});
