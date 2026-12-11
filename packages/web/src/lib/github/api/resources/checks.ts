/**
 * @packageDocumentation
 *
 * Check runs: a finished check reported on a commit.
 */

import { CreatedSchema } from '../models';
import type { CheckRun } from '../models';
import type { Calls } from './calls';

/**
 * Reports a finished check on a commit, which shows on the pull requests that contain it.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param run - the finished check
 */
export async function createCheckRun(
  api: Calls,
  fullName: string,
  run: CheckRun,
): Promise<void> {
  await api.write(
    'POST',
    `/repos/${fullName}/check-runs`,
    { ...run, status: 'completed' },
    CreatedSchema,
  );
}
