/**
 * Read the signed-in person's GitHub installations again.
 *
 *   POST /api/github/syncs → 200 {repositories, deployed, domains_added}.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController, ApiError } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The controller of `/api/github/syncs`. */
const syncs = new ApiController<number>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => services().auth.liveUid(request),
}).on({
  method: 'POST',
  handle: async ({ ctx: uid }) => {
    const { github } = services();
    if (!github.config) {
      throw new ApiError(
        503,
        '/problems/not-configured',
        'GitHub is not set up',
        'GitHub is not set up on this site.',
      );
    }
    const result = await github.syncAll(uid);
    if (result.failures.length > 0 && result.repositories === 0) {
      throw new ApiError(
        502,
        '/problems/github-unreachable',
        'GitHub could not be read',
        result.failures.join('; '),
      );
    }
    return {
      repositories: result.repositories,
      deployed: result.deployed,
      domains_added: result.domainsAdded,
    };
  },
});

export const { POST } = syncs.handlers();
