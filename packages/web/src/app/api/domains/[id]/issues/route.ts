/**
 * The GitHub issues Plumbline keeps for a domain's repository.
 *
 *   GET /api/domains/{id}/issues → 200, the issues.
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

/** The controller of `/api/domains/{id}/issues`. */
const issues = new ApiController<DomainContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    domainId: params['id'] ?? '',
  }),
}).on({
  method: 'GET',
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: async ({ ctx }) => {
    const domain = await services().domains.ownedDomain(ctx.uid, ctx.domainId);
    return {
      items: domain.repo
        ? await services().suite.issueHistory.issuesOf(domain.repo, domain.host)
        : [],
    };
  },
});

export const { GET } = issues.handlers();
