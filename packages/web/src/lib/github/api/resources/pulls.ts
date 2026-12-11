/**
 * @packageDocumentation
 *
 * The pull requests that contain a commit.
 */

import { z } from 'zod';

import { PullRefModel } from '../models';
import type { PullRef } from '../models';
import type { Calls } from './calls';

/**
 * The pull requests that contain a commit, the merged ones first.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param sha - the commit
 * @returns the pull requests
 */
export async function pullRequestsOf(
  api: Calls,
  fullName: string,
  sha: string,
): Promise<PullRef[]> {
  const pulls = await api.json(
    `/repos/${fullName}/commits/${encodeURIComponent(sha)}/pulls`,
    z.array(PullRefModel.schema),
  );
  return pulls.toSorted(
    (a, b) => Number(Boolean(b.merged_at)) - Number(Boolean(a.merged_at)),
  );
}
