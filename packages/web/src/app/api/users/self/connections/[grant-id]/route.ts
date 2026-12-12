/**
 * Disconnect an app: its access and refresh tokens stop working immediately.
 *
 *   DELETE /api/users/self/connections/:grant_id → 204.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api, ApiError } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller and the connection the path names. */
interface GrantContext {
  readonly uid: number;
  readonly consentId: string;
}

/** The API of one connection. */
const connection = new Api<GrantContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      consentId: params['grant-id'] ?? '',
    }),
  },
}).on('DELETE', {
  handle: async ({ caller }) => {
    if (
      !(await services().identity.account.connections.revokeConnectedApp(
        caller.uid,
        caller.consentId,
      ))
    ) {
      throw ApiError.notFound('connected app');
    }
  },
});

export const { DELETE } = connection.handlers();
