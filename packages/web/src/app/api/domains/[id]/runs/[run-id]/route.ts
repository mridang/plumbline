/**
 * One run of a domain's checks, with its outcomes.
 *
 *   GET /api/domains/{id}/runs/{run-id} → 200, one run with its outcomes.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller, the domain and the run the path names. */
interface RunContext {
  readonly uid: number;
  readonly domainId: string;
  readonly runId: string;
}

/** The controller of `/api/domains/{id}/runs/{run-id}`. */
const run = new ApiController<RunContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    domainId: params['id'] ?? '',
    runId: params['run-id'] ?? '',
  }),
}).on({
  method: 'GET',
  headers: { 'Cache-Control': 'private, no-cache' },
  missing: 'run',
  handle: async ({ ctx }) =>
    services().reports.getRun(
      ctx.uid,
      await services().domains.ownedDomain(ctx.uid, ctx.domainId),
      ctx.runId,
    ),
  view: (found) => services().reports.runResource(found),
});

export const { GET } = run.handlers();
