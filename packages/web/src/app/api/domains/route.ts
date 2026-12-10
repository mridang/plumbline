/**
 * The domains the signed-in person keeps an eye on.
 *
 *   GET  /api/domains        → 200, a page of domains.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';
import type { Domain } from '@/domain/domains';

export const dynamic = 'force-dynamic';

/** The signed-in caller's id. */
interface UidContext {
  readonly uid: number;
}

/** The controller of `/api/domains`: a person's domains are theirs alone, so nothing here is kept by a shared cache. */
const domains = new ApiController<UidContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => ({
    uid: await services().auth.liveUid(request),
  }),
}).on({
  method: 'GET',
  list: true,
  headers: { 'Cache-Control': 'private, no-cache' },
  view: (domain: Domain) => services().domains.domainResource(domain),
  handle: async ({ ctx, page }) =>
    page.slice(
      await services().domains.repository.listDomains(ctx.uid),
      (domain) => ({
        key: domain.created_at,
        id: domain.id,
      }),
    ),
});

export const { GET } = domains.handlers();
