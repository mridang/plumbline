/**
 * The apps (ChatGPT, Claude…) the user has connected with sign-in.
 *
 *   GET /api/users/self/connections.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';
import type { StoredConnectedApp } from '@/domain/modules/identity';

export const dynamic = 'force-dynamic';

/** The API of the connections collection. */
const connections = new Api<number>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => services().guards.api.liveUid(request),
  },
}).on('GET', {
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: async ({ caller: uid }) => ({
    items: await services().identity.account.connections.listConnectedApps(uid),
  }),
  view: (app: StoredConnectedApp) =>
    services().identity.account.connectedAppResource(app),
});

export const { GET } = connections.handlers();
