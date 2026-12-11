/**
 * @packageDocumentation
 *
 * The four ways a resource reaches GitHub. Each resource function takes one of
 * these, so it can be run against the real {@link GitHubClient} or against any
 * other implementation with the same shape, and never reads a token or a
 * `fetch` of its own.
 */

import type { z } from 'zod';

/** What a resource needs from the REST client. */
export interface Calls {
  /**
   * A JSON document, checked against `schema`.
   *
   * @param path - the path on `api.github.com`
   * @param schema - what the document must look like
   * @returns the document
   */
  json<T>(path: string, schema: z.ZodType<T>): Promise<T>;

  /**
   * What GitHub answers to a POST or PATCH of `body`, checked against `schema`.
   *
   * @param method - the method to send
   * @param path - the path on `api.github.com`
   * @param body - the JSON body to send
   * @param schema - what the answer must look like
   * @returns the answer
   */
  write<T>(
    method: 'POST' | 'PATCH',
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T>;

  /**
   * A file's text, refused past `maxBytes` when that is given.
   *
   * @param path - the path on `api.github.com`
   * @param maxBytes - the most bytes to read
   * @returns the text
   */
  text(path: string, maxBytes?: number): Promise<string>;

  /**
   * Every item of a paged list, up to a fixed number of pages.
   *
   * @param path - the path on `api.github.com`
   * @param schema - what a page must look like
   * @param pick - takes the items out of a page
   * @returns the items of every page read
   */
  list<P, I>(
    path: string,
    schema: z.ZodType<P>,
    pick: (page: P) => readonly I[],
  ): Promise<I[]>;

  /**
   * A POST that GitHub answers with no body (a 204).
   *
   * @param path - the path on `api.github.com`
   * @param body - the JSON body to send
   * @returns nothing once GitHub has accepted the event
   */
  dispatch(path: string, body: unknown): Promise<void>;
}
