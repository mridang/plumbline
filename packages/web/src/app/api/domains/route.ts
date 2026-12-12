/**
 * The domains the signed-in person keeps an eye on.
 *
 *   GET  /api/domains        → 200, a page of domains.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';
import type { Domain } from '@/domain/modules/domains';

export const dynamic = 'force-dynamic';

/** The signed-in caller's id. */
interface UidContext {
  readonly uid: number;
}

/** The API of `/api/domains`: a person's domains are theirs alone, so nothing here is kept by a shared cache. */
const domains = new Api<UidContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => ({
      uid: await services().guards.api.liveUid(request),
    }),
  },
}).on('GET', {
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  view: (domain: Domain) => services().domains.domainResource(domain),
  handle: async ({ caller, page }) =>
    page.slice(
      await services().domains.repository.listDomains(caller.uid),
      (domain) => ({
        key: domain.created_at,
        id: domain.id,
      }),
    ),
});

export const { GET } = domains.handlers();
