/**
 * Turn the checks of a repository off or on, for the person who installed the
 * app on it.
 *
 *   PUT    /api/users/self/repositories/disabled/:owner/:repo → 204
 *   DELETE /api/users/self/repositories/disabled/:owner/:repo → 204.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController, ApiError } from '@/lib/api';
import { services } from '@/domain/services';
import { NOT_INSTALLER } from '@/components/repos/checks-messages';

export const dynamic = 'force-dynamic';

/** The caller and the repository the path names, when it names one. */
interface RepoContext {
  readonly uid: number;
  readonly repo: string | null;
}

/**
 * The repository, if the caller may change it.
 *
 * @param uid - the signed-in person's id
 * @param repo - the repository, or null for a path that names none
 * @returns the repository
 * @throws {ApiError} a 404 when they cannot see it, a 403 when they did not install the app on it
 */
async function mayManage(uid: number, repo: string | null): Promise<string> {
  const { disabled } = services().github;
  if (repo === null || !(await disabled.canSeeRepo(uid, repo))) {
    throw ApiError.notFound('repository');
  }
  if (!(await disabled.canManageRepo(uid, repo))) {
    throw ApiError.forbidden(NOT_INSTALLER);
  }
  return repo;
}

/** The controller of the disabled-repository resource. */
const disabledRepository = new ApiController<RepoContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    repo: services().github.repoName(
      params['owner'] ?? '',
      params['repo'] ?? '',
    ),
  }),
})
  .on({
    method: 'PUT',
    handle: async ({ ctx }) => {
      await services().suite.pauseRepo(
        ctx.uid,
        await mayManage(ctx.uid, ctx.repo),
      );
    },
  })
  .on({
    method: 'DELETE',
    handle: async ({ ctx }) => {
      if (
        !(await services().github.disabled.enableRepo(
          await mayManage(ctx.uid, ctx.repo),
        ))
      ) {
        throw ApiError.notFound('repository');
      }
    },
  });

export const { PUT, DELETE } = disabledRepository.handlers();
