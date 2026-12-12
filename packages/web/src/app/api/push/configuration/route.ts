/**
 * The key a browser subscribes to Web Push with.
 *
 *   GET /api/push/configuration → 200 (401 without a session).
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The API of `/api/push/configuration`: the public key a browser subscribes with. */
const configuration = new Api<number>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => services().guards.api.liveUid(request),
  },
}).on('GET', {
  headers: { 'Cache-Control': 'private, max-age=3600' },
  handle: () => ({ vapid_public_key: services().push.vapidPublicKey }),
});

export const { GET } = configuration.handlers();
