/**
 * The runs of the checks of a domain, whoever started them.
 *
 *   GET /api/domains/{id}/runs → 200, a page of runs.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller and the domain the path names. */
interface DomainContext {
  readonly uid: number;
  readonly domainId: string;
}

/** The controller of `/api/domains/{id}/runs`: a person's runs are theirs alone, so nothing here is kept by a shared cache. */
const runs = new ApiController<DomainContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    domainId: params['id'] ?? '',
  }),
}).on({
  method: 'GET',
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: async ({ ctx, page }) =>
    services().reports.listRuns(
      ctx.uid,
      await services().domains.ownedDomain(ctx.uid, ctx.domainId),
      page.limit,
      page.after,
    ),
});

export const { GET } = runs.handlers();
