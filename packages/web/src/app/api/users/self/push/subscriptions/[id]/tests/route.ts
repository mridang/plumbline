/**
 * `POST /api/users/self/push/subscriptions/:id/tests`: send a test notification
 * to one of the person's subscriptions.
 */

import { Api } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller and the subscription the path names. */
interface SubscriptionContext {
  readonly uid: number;
  readonly id: string | undefined;
}

/** The API that sends a test notification to one subscription. */
const tests = new Api<SubscriptionContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      id: params['id'],
    }),
  },
}).on('POST', {
  handle: async ({ caller }) => services().push.sendTest(caller.uid, caller.id),
});

export const { POST } = tests.handlers();
