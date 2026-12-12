/**
 * Turn the checks of a repository off or on, for the person who installed the
 * app on it.
 *
 *   PUT    /api/users/self/repositories/disabled/:owner/:repo → 204
 *   DELETE /api/users/self/repositories/disabled/:owner/:repo → 204.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api, ApiError } from '@/lib/api';
import { services } from '@/domain/services';
import { NOT_INSTALLER } from '@/domain/views/github';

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
  const { disabled } = services().repositories;
  if (repo === null || !(await services().findVisibleRepo.canSee(uid, repo))) {
    throw ApiError.notFound('repository');
  }
  if (!(await disabled.canManageRepo(uid, repo))) {
    throw ApiError.forbidden(NOT_INSTALLER);
  }
  return repo;
}

/** The API of the disabled-repository resource. */
const disabledRepository = new Api<RepoContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      repo: services().github.repoName(
        params['owner'] ?? '',
        params['repo'] ?? '',
      ),
    }),
  },
})
  .on('PUT', {
    handle: async ({ caller }) => {
      await services().pauseRepository.run(
        caller.uid,
        await mayManage(caller.uid, caller.repo),
      );
    },
  })
  .on('DELETE', {
    handle: async ({ caller }) => {
      if (
        !(await services().repositories.disabled.enableRepo(
          await mayManage(caller.uid, caller.repo),
        ))
      ) {
        throw ApiError.notFound('repository');
      }
    },
  });

export const { PUT, DELETE } = disabledRepository.handlers();
