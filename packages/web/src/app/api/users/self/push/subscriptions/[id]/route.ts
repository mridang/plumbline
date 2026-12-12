/**
 * `DELETE /api/users/self/push/subscriptions/:id`: forget one of the person's Web Push
 * subscriptions. A subscription belongs to whoever registered it, and nobody
 * else can see or remove it.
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

/** The API of one subscription. */
const subscription = new Api<SubscriptionContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      id: params['id'],
    }),
  },
}).on('DELETE', {
  handle: async ({ caller }) => services().push.forget(caller.uid, caller.id),
});

export const { DELETE } = subscription.handlers();
