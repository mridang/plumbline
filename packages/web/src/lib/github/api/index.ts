/**
 * @packageDocumentation
 *
 * Public surface of the GitHub REST client package: the {@link GitHubClient},
 * its error types and the models the app reads and writes.
 */

export { GitHubClient } from './client';
export { GitHubError, TooLargeError } from './errors';
export type { Calls } from './resources';
export { AccessiblePageSchema, InstallationsPageSchema } from './models';
export type {
  CheckRun,
  IssueChange,
  IssueRef,
  NewIssue,
  PullRef,
  Repo,
} from './models';
