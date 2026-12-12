/**
 * One run of a domain's checks, with its outcomes.
 *
 *   GET /api/domains/{id}/runs/{run-id} → 200, one run with its outcomes.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The caller, the domain and the run the path names. */
interface RunContext {
  readonly uid: number;
  readonly domainId: string;
  readonly runId: string;
}

/** The API of `/api/domains/{id}/runs/{run-id}`. */
const run = new Api<RunContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      domainId: params['id'] ?? '',
      runId: params['run-id'] ?? '',
    }),
  },
}).on('GET', {
  headers: { 'Cache-Control': 'private, no-cache' },
  missing: 'run',
  handle: async ({ caller }) =>
    services().reports.getRun(
      caller.uid,
      await services().domains.ownedDomain(caller.uid, caller.domainId),
      caller.runId,
    ),
  view: (found) => services().reports.runResource(found),
});

export const { GET } = run.handlers();
