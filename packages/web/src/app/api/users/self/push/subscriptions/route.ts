/**
 * `POST /api/users/self/push/subscriptions`: register the browser's Web Push
 * subscription for the signed-in person. A browser that registers again gets
 * its subscription back (200), a new one is created (201).
 */

import { ApiController } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The controller of the subscriptions collection. */
const subscriptions = new ApiController<number>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => services().auth.liveUid(request),
}).on({
  method: 'POST',
  body: {
    parse: (body) => services().push.check(body),
    notObject: 'The body must be a push subscription object.',
    invalid: 'The subscription is not valid.',
  },
  handle: async ({ ctx: uid, body: subscription }) =>
    services().push.register(uid, subscription),
  created: (result) => !result.existed,
  location: (result) => `/api/users/self/push/subscriptions/${result.id}`,
  view: (result) => ({ id: result.id }),
});

export const { POST } = subscriptions.handlers();
