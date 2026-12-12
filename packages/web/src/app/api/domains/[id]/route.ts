/**
 * One of the signed-in person's domains.
 *
 *   GET   /api/domains/{id}           → 200 + ETag.
 *   PATCH /api/domains/{id} {checks}  → 200 + ETag (If-Match honoured).
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api, ApiError } from '@/lib/api';
import { services } from '@/domain/services';
import type { Domain } from '@/domain/modules/domains';

export const dynamic = 'force-dynamic';

/** The caller and the domain the path names. */
interface DomainContext {
  readonly uid: number;
  readonly id: string;
}

/** A person's domains are theirs alone: nothing here is kept by a shared cache. */
const PRIVATE = { 'Cache-Control': 'private, no-cache' } as const;

/** The API of `/api/domains/{id}`. */
const domain = new Api<DomainContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      id: params['id'] ?? '',
    }),
  },
})
  .on('GET', {
    headers: PRIVATE,
    etag: true,
    view: (found: Domain) => services().domains.domainResource(found),
    handle: async ({ caller }) =>
      services().domains.ownedDomain(caller.uid, caller.id),
  })
  .on('PATCH', {
    headers: PRIVATE,
    etag: true,
    view: (found: Domain) => services().domains.domainResource(found),
    body: {
      mediaTypes: ['application/merge-patch+json'],
      notObject: 'The patch must be a JSON object.',
      invalid: 'The patch is not valid.',
    },
    input: (body) => services().domains.parseDomainPatch(body),
    precondition: async ({ caller }) =>
      services().domains.domainResource(
        await services().domains.ownedDomain(caller.uid, caller.id),
      ),
    handle: async ({ caller, input }) => {
      const updated = await services().domains.repository.setDomainChecks(
        caller.uid,
        caller.id,
        input,
      );
      if (!updated) {
        throw ApiError.notFound('domain');
      }
      return updated;
    },
  });

export const { GET, PATCH } = domain.handlers();
