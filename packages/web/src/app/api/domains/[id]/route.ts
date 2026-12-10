/**
 * One of the signed-in person's domains.
 *
 *   GET   /api/domains/{id}           → 200 + ETag.
 *   PATCH /api/domains/{id} {checks}  → 200 + ETag (If-Match honoured).
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController, ApiError } from '@/lib/api';
import { services } from '@/domain/services';
import type { Domain } from '@/domain/domains';

export const dynamic = 'force-dynamic';

/** The caller and the domain the path names. */
interface DomainContext {
  readonly uid: number;
  readonly id: string;
}

/** A person's domains are theirs alone: nothing here is kept by a shared cache. */
const PRIVATE = { 'Cache-Control': 'private, no-cache' } as const;

/** The controller of `/api/domains/{id}`. */
const domain = new ApiController<DomainContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    id: params['id'] ?? '',
  }),
})
  .on({
    method: 'GET',
    headers: PRIVATE,
    etag: true,
    view: (found: Domain) => services().domains.domainResource(found),
    handle: async ({ ctx }) => services().domains.ownedDomain(ctx.uid, ctx.id),
  })
  .on({
    method: 'PATCH',
    headers: PRIVATE,
    etag: true,
    view: (found: Domain) => services().domains.domainResource(found),
    body: {
      parse: (body) => services().domains.parseDomainPatch(body),
      mediaTypes: ['application/merge-patch+json'],
      notObject: 'The patch must be a JSON object.',
      invalid: 'The patch is not valid.',
    },
    precondition: async ({ ctx }) =>
      services().domains.domainResource(
        await services().domains.ownedDomain(ctx.uid, ctx.id),
      ),
    handle: async ({ ctx, body }) => {
      const updated = await services().domains.repository.setDomainChecks(
        ctx.uid,
        ctx.id,
        body,
      );
      if (!updated) {
        throw ApiError.notFound('domain');
      }
      return updated;
    },
  });

export const { GET, PATCH } = domain.handlers();
