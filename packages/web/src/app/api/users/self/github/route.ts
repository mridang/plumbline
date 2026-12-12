/**
 * The signed-in person's connected GitHub account.
 *
 *   DELETE /api/users/self/github → 204 (404 when none is connected).
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api, ApiError } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The API of `/api/users/self/github`: the GitHub account linked to the signed-in person. */
const link = new Api<number>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => services().guards.api.liveUid(request),
  },
}).on('DELETE', {
  handle: async ({ caller: uid }) => {
    const { github: githubService } = services();
    const github = githubService.links;
    if (!(await github.getLink(uid))) {
      throw ApiError.notFound('GitHub account');
    }
    await github.unlinkAccount(uid);
  },
});

export const { DELETE } = link.handlers();
