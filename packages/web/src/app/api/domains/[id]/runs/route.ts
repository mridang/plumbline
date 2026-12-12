/**
 * The runs of the checks of a domain, whoever started them.
 *
 *   GET /api/domains/{id}/runs → 200, a page of runs.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller and the domain the path names. */
interface DomainContext {
  readonly uid: number;
  readonly domainId: string;
}

/** The API of `/api/domains/{id}/runs`: a person's runs are theirs alone, so nothing here is kept by a shared cache. */
const runs = new Api<DomainContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      domainId: params['id'] ?? '',
    }),
  },
}).on('GET', {
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: async ({ caller, page }) =>
    services().reports.listRuns(
      caller.uid,
      await services().domains.ownedDomain(caller.uid, caller.domainId),
      page.limit,
      page.after,
    ),
});

export const { GET } = runs.handlers();
