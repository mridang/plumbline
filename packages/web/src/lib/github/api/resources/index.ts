/**
 * @packageDocumentation
 *
 * The resources of the GitHub REST API, one module each, every function taking
 * the {@link Calls} it needs as its first argument.
 */

export type { Calls } from './calls';
export { installationRepositories, fileText, filePaths } from './repositories';
export { openIssue, editIssue, commentOnIssue } from './issues';
export { pullRequestsOf } from './pulls';
export { createCheckRun } from './checks';
export { dispatchEvent } from './dispatch';
