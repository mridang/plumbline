/**
 * Disconnect an app: its access and refresh tokens stop working immediately.
 *
 *   DELETE /api/users/self/connections/:grant_id → 204.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController, ApiError } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller and the connection the path names. */
interface GrantContext {
  readonly uid: number;
  readonly consentId: string;
}

/** The controller of one connection. */
const connection = new ApiController<GrantContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    consentId: params['grant-id'] ?? '',
  }),
}).on({
  method: 'DELETE',
  handle: async ({ ctx }) => {
    if (
      !(await services().account.connections.revokeConnectedApp(
        ctx.uid,
        ctx.consentId,
      ))
    ) {
      throw ApiError.notFound('connected app');
    }
  },
});

export const { DELETE } = connection.handlers();
