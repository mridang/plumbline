/**
 * `DELETE /api/users/self/push/subscriptions/:id`: forget one of the person's Web Push
 * subscriptions. A subscription belongs to whoever registered it, and nobody
 * else can see or remove it.
 */

import { ApiController } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller and the subscription the path names. */
interface SubscriptionContext {
  readonly uid: number;
  readonly id: string | undefined;
}

/** The controller of one subscription. */
const subscription = new ApiController<SubscriptionContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    id: params['id'],
  }),
}).on({
  method: 'DELETE',
  handle: async ({ ctx }) => services().push.forget(ctx.uid, ctx.id),
});

export const { DELETE } = subscription.handlers();
