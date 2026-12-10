/**
 * The signed-in person's connected GitHub account.
 *
 *   DELETE /api/users/self/github → 204 (404 when none is connected).
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController, ApiError } from '@/lib/api';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The controller of `/api/users/self/github`. */
const link = new ApiController<number>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => services().auth.liveUid(request),
}).on({
  method: 'DELETE',
  handle: async ({ ctx: uid }) => {
    const { github: githubService } = services();
    const github = githubService.links;
    if (!(await github.getLink(uid))) {
      throw ApiError.notFound('GitHub account');
    }
    await github.unlinkAccount(uid);
  },
});

export const { DELETE } = link.handlers();
