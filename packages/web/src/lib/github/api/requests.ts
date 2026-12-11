/**
 * @packageDocumentation
 *
 * The request layer of the GitHub REST client: the JSON reads and writes, the
 * text reads, the empty-answer dispatch and the paged lists. It implements
 * {@link Calls}, which is all the resource modules need, and is the base of
 * {@link GitHubClient}, which adds the operations on top.
 */

import { decodeChunks, readChunks } from '@/utils/body';
import { JsonClient } from '../transport/json';
import { TooLargeError } from './errors';
import { API, JSON_ACCEPT, headersFor, send, unwrap } from './request';
import type { z } from 'zod';
import type { Calls } from './resources';

/** The page size GitHub allows at most. */
const PER_PAGE = 100;

/** The most pages read of a list, so a huge account cannot run a request out of time. */
const MAX_PAGES = 5;

/** Talks to the GitHub API with one bearer token. */
export class GitHubRequests implements Calls {
  /** The `fetch` every request goes through, wrapped so Workers accept it as a method call. */
  readonly #fetch: typeof fetch;
  /** The JSON layer that reads and writes documents. */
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
   * A POST whose answer is empty (a 204).
   *
   * @param path - the path on `api.github.com`
   * @param body - the JSON body to send
   */
  async dispatch(path: string, body: unknown): Promise<void> {
    await send(this.#fetch, this.token, path, JSON_ACCEPT, {
      method: 'POST',
      body,
    });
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
}
