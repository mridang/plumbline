/**
 * @packageDocumentation
 *
 * A thin GitHub REST client. The JSON reads and writes go through
 * {@link JsonClient} and decode with Zod; raw file text and the empty-answer
 * dispatch are direct fetches, since they are not JSON request/response calls.
 * It is built with a bearer token (an installation's, or a person's) and an
 * injected `fetch`, and knows nothing about what the app stores. A failed call
 * throws a {@link GitHubError} carrying the HTTP status.
 *
 * The request layer lives in `requests.ts` ({@link GitHubRequests}), and this
 * class adds the operations. Those live in `resources/`, one module per kind of
 * resource; the methods here hand each one this client as its {@link Calls}.
 */

import { GitHubRequests } from './requests';
import {
  commentOnIssue,
  createCheckRun,
  dispatchEvent,
  editIssue,
  fileText,
  filePaths,
  installationRepositories,
  openIssue,
  pullRequestsOf,
} from './resources';
import type {
  CheckRun,
  IssueChange,
  IssueRef,
  NewIssue,
  PullRef,
  Repo,
} from './models';

/** Talks to the GitHub API with one bearer token. */
export class GitHubClient extends GitHubRequests {
  /**
   * The repositories an installation token can reach.
   *
   * @returns the repositories
   */
  async repositories(): Promise<Repo[]> {
    return installationRepositories(this);
  }

  /**
   * The paths of every file of a repository's branch.
   *
   * @param fullName - the repository, as `owner/name`
   * @param branch - the branch
   * @returns the paths of its files
   */
  async filePaths(fullName: string, branch: string): Promise<string[]> {
    return filePaths(this, fullName, branch);
  }

  /**
   * Opens an issue.
   *
   * @param fullName - the repository, as `owner/name`
   * @param issue - the issue to open
   * @returns the issue as GitHub reports it
   */
  async openIssue(fullName: string, issue: NewIssue): Promise<IssueRef> {
    return openIssue(this, fullName, issue);
  }

  /**
   * Changes an issue: its text, or whether it is open.
   *
   * @param fullName - the repository, as `owner/name`
   * @param number - the issue's number
   * @param change - what to change
   * @returns the issue as GitHub reports it
   */
  async editIssue(
    fullName: string,
    number: number,
    change: IssueChange,
  ): Promise<IssueRef> {
    return editIssue(this, fullName, number, change);
  }

  /**
   * Adds a comment to an issue.
   *
   * @param fullName - the repository, as `owner/name`
   * @param number - the issue's number
   * @param body - the comment's text
   */
  async commentOnIssue(
    fullName: string,
    number: number,
    body: string,
  ): Promise<void> {
    await commentOnIssue(this, fullName, number, body);
  }

  /**
   * The pull requests that contain a commit, the merged ones first.
   *
   * @param fullName - the repository, as `owner/name`
   * @param sha - the commit
   * @returns the pull requests
   */
  async pullRequestsOf(fullName: string, sha: string): Promise<PullRef[]> {
    return pullRequestsOf(this, fullName, sha);
  }

  /**
   * Reports a finished check on a commit, which shows on the pull requests that contain it.
   *
   * @param fullName - the repository, as `owner/name`
   * @param run - the finished check
   */
  async createCheckRun(fullName: string, run: CheckRun): Promise<void> {
    await createCheckRun(this, fullName, run);
  }

  /**
   * Sends a `repository_dispatch` event, which starts the repository's
   * workflows that listen for `eventType`. GitHub answers 204 with no body.
   *
   * @param fullName - the repository, as `owner/name`
   * @param eventType - the event type workflows listen for
   * @param clientPayload - what the workflows are told
   */
  async dispatchEvent(
    fullName: string,
    eventType: string,
    clientPayload: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    await dispatchEvent(this, fullName, eventType, clientPayload);
  }

  /**
   * One file of a repository, as text, at most `maxBytes` long when that is given.
   *
   * @param fullName - the repository, as `owner/name`
   * @param path - the file's path in the repository
   * @param branch - the branch to read it from
   * @param maxBytes - the most bytes to read
   * @returns the file's text
   */
  async file(
    fullName: string,
    path: string,
    branch: string,
    maxBytes?: number,
  ): Promise<string> {
    return fileText(this, fullName, path, branch, maxBytes);
  }
}
