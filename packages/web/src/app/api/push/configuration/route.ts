/**
 * The key a browser subscribes to Web Push with.
 *
 *   GET /api/push/configuration → 200 (401 without a session).
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The controller of `/api/push/configuration`. */
const configuration = new ApiController<number>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => services().auth.liveUid(request),
}).on({
  method: 'GET',
  headers: { 'Cache-Control': 'private, max-age=3600' },
  handle: () => ({ vapid_public_key: services().push.vapidPublicKey }),
});

export const { GET } = configuration.handlers();
