/**
 * Read the signed-in person's GitHub installations again.
 *
 *   POST /api/github/syncs → 200 {repositories, deployed, domains_added}.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api, ApiError } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The API of `/api/github/syncs`: the signed-in person's repositories are read again. */
const syncs = new Api<number>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => services().guards.api.liveUid(request),
  },
}).on('POST', {
  handle: async ({ caller: uid }) => {
    const { github, syncAccountRepositories } = services();
    if (!github.config) {
      throw new ApiError(
        503,
        '/problems/not-configured',
        'GitHub is not set up',
        'GitHub is not set up on this site.',
      );
    }
    const result = await syncAccountRepositories.run(uid);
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
