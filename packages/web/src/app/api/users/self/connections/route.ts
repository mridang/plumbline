/**
 * The apps (ChatGPT, Claude…) the user has connected with sign-in.
 *
 *   GET /api/users/self/connections.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';
import type { StoredConnectedApp } from '@/domain/account';

export const dynamic = 'force-dynamic';

/** The controller of the connections collection. */
const connections = new ApiController<number>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => services().auth.liveUid(request),
}).on({
  method: 'GET',
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  view: (app: StoredConnectedApp) =>
    services().account.connectedAppResource(app),
  handle: async ({ ctx: uid }) => ({
    items: await services().account.connections.listConnectedApps(uid),
  }),
});

export const { GET } = connections.handlers();
