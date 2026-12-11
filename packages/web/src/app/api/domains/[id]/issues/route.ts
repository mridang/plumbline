/**
 * The GitHub issues Plumbline keeps for a domain's repository.
 *
 *   GET /api/domains/{id}/issues → 200, the issues.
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

/** The API of `/api/domains/{id}/issues`. */
const issues = new Api<DomainContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().identity.liveUid(request),
      domainId: params['id'] ?? '',
    }),
  },
}).on('GET', {
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: async ({ caller }) => {
    const domain = await services().domains.ownedDomain(
      caller.uid,
      caller.domainId,
    );
    return {
      items: domain.repo
        ? await services().suite.issueHistory.issuesOf(domain.repo, domain.host)
        : [],
    };
  },
});

export const { GET } = issues.handlers();
