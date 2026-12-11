/**
 * @packageDocumentation
 *
 * Issues: opening one, changing it, and commenting on it.
 */

import { Created, IssueRefModel } from '../models';
import type { IssueChange, IssueRef, NewIssue } from '../models';
import type { Calls } from './calls';

/**
 * Opens an issue.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param issue - the issue to open
 * @returns the issue as GitHub reports it
 */
export async function openIssue(
  api: Calls,
  fullName: string,
  issue: NewIssue,
): Promise<IssueRef> {
  return api.write(
    'POST',
    `/repos/${fullName}/issues`,
    issue,
    IssueRefModel.schema,
  );
}

/**
 * Changes an issue: its text, or whether it is open.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param number - the issue's number
 * @param change - what to change
 * @returns the issue as GitHub reports it
 */
export async function editIssue(
  api: Calls,
  fullName: string,
  number: number,
  change: IssueChange,
): Promise<IssueRef> {
  return api.write(
    'PATCH',
    `/repos/${fullName}/issues/${number}`,
    change,
    IssueRefModel.schema,
  );
}

/**
 * Adds a comment to an issue.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param number - the issue's number
 * @param body - the comment's text
 */
export async function commentOnIssue(
  api: Calls,
  fullName: string,
  number: number,
  body: string,
): Promise<void> {
  await api.write(
    'POST',
    `/repos/${fullName}/issues/${number}/comments`,
    { body },
    Created.schema,
  );
}
