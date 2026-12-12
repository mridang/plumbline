/**
 * `POST /api/users/self/push/subscriptions`: register the browser's Web Push
 * subscription for the signed-in person. A browser that registers again gets
 * its subscription back (200), a new one is created (201).
 */

import { Api } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The API of the subscriptions collection. */
const subscriptions = new Api<number>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => services().guards.api.liveUid(request),
  },
}).on('POST', {
  input: (body) => services().push.check(body),
  body: {
    notObject: 'The body must be a push subscription object.',
    invalid: 'The subscription is not valid.',
  },
  handle: async ({ caller: uid, input: subscription }) =>
    services().push.register(uid, subscription),
  created: (result) => !result.existed,
  location: (result) => `/api/users/self/push/subscriptions/${result.id}`,
  view: (result) => ({ id: result.id }),
});

export const { POST } = subscriptions.handlers();
