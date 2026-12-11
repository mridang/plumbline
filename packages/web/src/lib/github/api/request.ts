/**
 * @packageDocumentation
 *
 * The request helpers of the GitHub REST client: the base address, the media
 * types, the headers every call carries, the one `fetch` that sends a request and
 * refuses a failed answer, and the step that turns a {@link Result} into a value or
 * a thrown error.
 */

import { GitHubError } from './errors';
import type { Result } from '../transport/result';

/** The base address of GitHub's REST API. */
export const API = 'https://api.github.com';

/** The media type to ask JSON documents in. */
export const JSON_ACCEPT = 'application/vnd.github+json';

/** What a write sends: the method and the JSON body. */
export interface Write {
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
