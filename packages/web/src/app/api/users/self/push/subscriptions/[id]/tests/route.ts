/**
 * `POST /api/users/self/push/subscriptions/:id/tests`: send a test notification
 * to one of the person's subscriptions.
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

/** The controller that sends a test notification to one subscription. */
const tests = new ApiController<SubscriptionContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    id: params['id'],
  }),
}).on({
  method: 'POST',
  handle: async ({ ctx }) => services().push.sendTest(ctx.uid, ctx.id),
});

export const { POST } = tests.handlers();
