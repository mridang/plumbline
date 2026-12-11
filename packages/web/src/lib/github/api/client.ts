/**
 * @packageDocumentation
 *
 * A thin GitHub REST client. The JSON reads and writes go through
 * {@link JsonClient} and decode with Zod; raw file text and the empty-answer
 * dispatch are direct fetches, since they are not JSON request/response calls.
 * It is built with a bearer token (an installation's, or a person's) and knows
 * nothing about what the app stores. A failed call throws a {@link GitHubError}
 * carrying the HTTP status.
 */

import { z } from 'zod';

import { decodeChunks, readChunks } from '@/utils/body';
import { JsonClient } from '../transport/json';
import { GitHubError, TooLargeError } from './errors';
import {
  CreatedSchema,
  IssueSchema,
  PullSchema,
  RepositoriesPageSchema,
  TreeSchema,
} from './models';
import type {
  CheckRun,
  IssueChange,
  IssueRef,
  NewIssue,
  PullRef,
  Repo,
} from './models';
import type { Result } from '../transport/result';

/** The base address of GitHub's REST API. */
const API = 'https://api.github.com';

/** The media type to ask JSON documents in. */
const JSON_ACCEPT = 'application/vnd.github+json';

/** The page size GitHub allows at most. */
const PER_PAGE = 100;

/** The most pages read of a list, so a huge account cannot run a request out of time. */
const MAX_PAGES = 5;

/** What a write sends: the method and the JSON body. */
interface Write {
  /** The method of the request. */
  readonly method: 'POST' | 'PATCH';
  /** The JSON body. */
  readonly body: unknown;
}

/**
 * The headers of a request.
 *
 * @param token - the bearer token the request carries
 * @param accept - the media type to ask for
 * @param writes - whether the request carries a JSON body
 * @returns the headers
 */
export function headersFor(token: string, accept: string, writes = false) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'plumbline',
    ...(writes ? { 'Content-Type': 'application/json' } : {}),
  };
}

/**
 * Send a request and refuse an answer that is not a success.
 *
 * @param fetcher - the `fetch` to send with
 * @param token - the bearer token the request carries
 * @param path - the path on `api.github.com`
 * @param accept - the media type to ask for
 * @param write - the method and body, for a request that writes
 * @returns the response
 */
export async function send(
  fetcher: typeof fetch,
  token: string,
  path: string,
  accept: string,
  write?: Write,
): Promise<Response> {
  const response = await fetcher(`${API}${path}`, {
    method: write?.method ?? 'GET',
    headers: headersFor(token, accept, write !== undefined),
    ...(write ? { body: JSON.stringify(write.body) } : {}),
  });
  if (!response.ok) {
    throw new GitHubError(
      `GitHub answered ${response.status} for ${path}`,
      response.status,
    );
  }
  return response;
}

/**
 * The decoded document of a call, or the {@link GitHubError} that says why not.
 *
 * @param path - the path, for the message
 * @param result - the outcome of the call
 * @returns the decoded document
 */
export function unwrap<T>(path: string, result: Result<T>): T {
  if (result.ok) {
    return result.value;
  }
  throw result.status !== undefined && result.status >= 400
    ? new GitHubError(
        `GitHub answered ${result.status} for ${path}`,
        result.status,
      )
    : new Error(
        `GitHub's answer for ${path} was not what was expected: ${result.error}`,
      );
}

/** Talks to the GitHub API with one bearer token. */
export class GitHubClient {
  /**
   *
   */
  readonly #fetch: typeof fetch;
  /**
   *
   */
  readonly #http: JsonClient;

  /**
   * Make a client.
   *
   * @param token - the installation or user access token
   * @param fetcher - the `fetch` to use; wrapped because Workers reject the global one called as a method
   */
  constructor(
    private readonly token: string,
    fetcher: typeof fetch = fetch,
  ) {
    this.#fetch = async (input, init) => fetcher(input, init);
    this.#http = new JsonClient(API, this.#fetch);
  }

  /**
   * A JSON document, checked against `schema`.
   *
   * @param path - the path on `api.github.com`
   * @param schema - what the document must look like
   * @returns the document
   */
  async json<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const result = await this.#http.request(
      {
        path,
        init: { method: 'GET', headers: headersFor(this.token, JSON_ACCEPT) },
      },
      schema,
    );
    return unwrap(path, result);
  }

  /**
   * What GitHub answers to a POST or PATCH of `body`, checked against `schema`.
   *
   * @param method - the method to send
   * @param path - the path on `api.github.com`
   * @param body - the JSON body to send
   * @param schema - what the answer must look like
   * @returns the answer
   */
  async write<T>(
    method: 'POST' | 'PATCH',
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const result = await this.#http.request(
      {
        path,
        init: {
          method,
          headers: headersFor(this.token, JSON_ACCEPT, true),
          body: JSON.stringify(body),
        },
      },
      schema,
    );
    return unwrap(path, result);
  }

  /**
   * A file's text; a file longer than `maxBytes` (when given) is refused with a {@link TooLargeError}.
   *
   * @param path - the path on `api.github.com`
   * @param maxBytes - the most bytes to read
   * @returns the text
   */
  async text(path: string, maxBytes?: number): Promise<string> {
    const response = await send(
      this.#fetch,
      this.token,
      path,
      'application/vnd.github.raw+json',
    );
    if (maxBytes === undefined) {
      return response.text();
    }
    const { chunks, truncated } = await readChunks(response.body, maxBytes);
    if (truncated) {
      throw new TooLargeError(path);
    }
    return decodeChunks(chunks);
  }

  /**
   * Every item of a paged list, up to {@link MAX_PAGES} pages. `pick` takes
   * the items out of a page (GitHub wraps some lists in an object).
   *
   * @param path - the path on `api.github.com`
   * @param schema - what a page must look like
   * @param pick - takes the items out of a page
   * @returns the items of every page read
   */
  async list<P, I>(
    path: string,
    schema: z.ZodType<P>,
    pick: (page: P) => readonly I[],
  ): Promise<I[]> {
    const from = async (page: number): Promise<I[]> => {
      const got = pick(
        await this.json(
          `${path}${path.includes('?') ? '&' : '?'}per_page=${PER_PAGE}&page=${page}`,
          schema,
        ),
      );
      return got.length < PER_PAGE || page >= MAX_PAGES
        ? [...got]
        : [...got, ...(await from(page + 1))];
    };
    return from(1);
  }

  /**
   * The repositories an installation token can reach.
   *
   * @returns the repositories
   */
  async repositories(): Promise<Repo[]> {
    return this.list(
      '/installation/repositories',
      RepositoriesPageSchema,
      (page) => page.repositories,
    );
  }

  /**
   * The paths of every file of a repository's branch.
   *
   * @param fullName - the repository, as `owner/name`
   * @param branch - the branch
   * @returns the paths of its files
   */
  async filePaths(fullName: string, branch: string): Promise<string[]> {
    const tree = await this.json(
      `/repos/${fullName}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      TreeSchema,
    );
    return tree.tree
      .filter((entry) => entry.type === 'blob')
      .map((entry) => entry.path);
  }

  /**
   * Opens an issue.
   *
   * @param fullName - the repository, as `owner/name`
   * @param issue - the issue to open
   * @returns the issue as GitHub reports it
   */
  async openIssue(fullName: string, issue: NewIssue): Promise<IssueRef> {
    return this.write('POST', `/repos/${fullName}/issues`, issue, IssueSchema);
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
    return this.write(
      'PATCH',
      `/repos/${fullName}/issues/${number}`,
      change,
      IssueSchema,
    );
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
    await this.write(
      'POST',
      `/repos/${fullName}/issues/${number}/comments`,
      { body },
      CreatedSchema,
    );
  }

  /**
   * The pull requests that contain a commit, the merged ones first.
   *
   * @param fullName - the repository, as `owner/name`
   * @param sha - the commit
   * @returns the pull requests
   */
  async pullRequestsOf(fullName: string, sha: string): Promise<PullRef[]> {
    const pulls = await this.json(
      `/repos/${fullName}/commits/${encodeURIComponent(sha)}/pulls`,
      z.array(PullSchema),
    );
    return pulls.toSorted(
      (a, b) => Number(Boolean(b.merged_at)) - Number(Boolean(a.merged_at)),
    );
  }

  /**
   * Reports a finished check on a commit, which shows on the pull requests that contain it.
   *
   * @param fullName - the repository, as `owner/name`
   * @param run - the finished check
   */
  async createCheckRun(fullName: string, run: CheckRun): Promise<void> {
    await this.write(
      'POST',
      `/repos/${fullName}/check-runs`,
      { ...run, status: 'completed' },
      CreatedSchema,
    );
  }

  /**
   * Sends a `repository_dispatch` event, which starts the repository's
   * workflows that listen for `eventType`. GitHub answers 204 with no body.
   * It needs the app's Contents permission to be read and write.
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
    await send(
      this.#fetch,
      this.token,
      `/repos/${fullName}/dispatches`,
      'application/vnd.github+json',
      {
        method: 'POST',
        body: { event_type: eventType, client_payload: clientPayload },
      },
    );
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
    const encoded = path
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return this.text(
      `/repos/${fullName}/contents/${encoded}?ref=${encodeURIComponent(branch)}`,
      maxBytes,
    );
  }
}
