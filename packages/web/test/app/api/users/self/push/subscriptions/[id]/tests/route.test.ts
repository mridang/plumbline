import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { POST } from '@/app/api/users/self/push/subscriptions/[id]/tests/route';
import { POST as register } from '@/app/api/users/self/push/subscriptions/route';
import { SubscriptionIds } from '@/lib/push';

import { APP_MIGRATIONS } from '../../../../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../../../../helpers/session';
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

const post = async (body: unknown) =>
  register(
    new Request(`${ORIGIN}/api/users/self/push/subscriptions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookie ?? '' },
      body: JSON.stringify(body),
    }),
  );

describe('POST /api/users/self/push/subscriptions/{id}/tests', () => {
  const test = async (id: string, as: string | null = cookie) =>
    POST(
      new Request(`${ORIGIN}/api/users/self/push/subscriptions/${id}/tests`, {
        method: 'POST',
        headers: as ? { cookie: as } : {},
      }),
      { params: Promise.resolve({ id }) },
    );

  it('answers 503 when the Worker has no VAPID keys', async () => {
    restore();
    await install(false);
    await post(GOOD);
    const res = await test(await ids.idFor(ENDPOINT));
    expect(res.status).toBe(503);
  });

  it('answers 404 for a subscription that is not the person’s', async () => {
    await post(GOOD);
    const res = await test(await ids.idFor(ENDPOINT), other);
    expect(res.status).toBe(404);
  });

  it('answers 401 for nobody signed in', async () => {
    const res = await test(await ids.idFor(ENDPOINT), null);
    expect(res.status).toBe(401);
  });
});
