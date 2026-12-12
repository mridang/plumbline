/**
 * @packageDocumentation
 *
 * The two things the app does with HTTP that belong to no capability of its
 * own: naming itself to the servers it calls, and reading the refusals its
 * own API sends back to the browser.
 */

import { ProblemError, USER_AGENT } from './model';
import type { Fetcher } from './ports';

/**
 * Makes the `fetch` the app's outbound clients (GitHub, Google, web push)
 * send through. The app identifies itself on every request it makes, so the
 * libraries that call those services do not have to know its name.
 */
export class OutboundFetch {
  /**
   * Wrap a `fetch` so every request it sends carries the app's `User-Agent`.
   * The request's own headers are kept, but the app's name replaces any
   * `User-Agent` the caller set.
   *
   * @param fetcher - the `fetch` to send through
   * @param userAgent - the value of the `User-Agent` header
   * @returns a `fetch` that sets the header on every request
   */
  public identifiedFetch(
    fetcher: Fetcher,
    userAgent: string = USER_AGENT,
  ): Fetcher {
    return async (input, init) => {
      const headers = new Map<string, string>([
        ...new Headers(input instanceof Request ? input.headers : undefined),
        ...new Headers(init?.headers),
        ['user-agent', userAgent],
      ]);
      return fetcher(input, { ...init, headers: [...headers] });
    };
  }
}

/**
 * The string at `key` in a parsed JSON object.
 *
 * @param body - parsed JSON of any shape
 * @param key - the member to read
 * @returns the member when it is a string, otherwise undefined
 */
function stringMember(body: unknown, key: string): string | undefined {
  const value: unknown =
    typeof body === 'object' && body !== null
      ? new Map(Object.entries(body)).get(key)
      : undefined;
  return typeof value === 'string' ? value : undefined;
}

/**
 * The strings in the array at `key` in a parsed JSON object.
 *
 * @param body - parsed JSON of any shape
 * @param key - the member to read
 * @returns the string items, or none when the member is not an array
 */
function stringListMember(body: unknown, key: string): readonly string[] {
  const value: unknown =
    typeof body === 'object' && body !== null
      ? new Map(Object.entries(body)).get(key)
      : undefined;
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/**
 * Browser-side reading of the API's error responses. The server emits RFC
 * 9457 problem details; this turns one back into a sentence to show the
 * person, and `ensureOk` throws it for a failed fetch so a caller can
 * `try`/`catch` one way for every request. It is client code and lives here
 * with the views, not in the server `lib/core/api` package.
 */
export class ProblemResponses {
  /**
   * The readable message from a failed API response: the detail, else the
   * title, plus any field messages; a generic line when the body is not JSON.
   *
   * @param res - the failed response
   * @returns a sentence to show
   */
  public async problemMessage(res: Response): Promise<string> {
    try {
      const body: unknown = await res.json();
      const main =
        stringMember(body, 'detail') ??
        stringMember(body, 'title') ??
        `Request failed (${res.status}).`;
      const errors = stringListMember(body, 'errors');
      return errors.length > 0 ? `${main} ${errors.join(' ')}` : main;
    } catch {
      return `Request failed (${res.status}).`;
    }
  }

  /**
   * The error to throw for a failed API response, to be shown with
   * {@link ProblemResponses.problemText}.
   *
   * @param res - the failed response
   * @returns the error, carrying the readable message
   */
  public async problemError(res: Response): Promise<ProblemError> {
    return new ProblemError(await this.problemMessage(res));
  }

  /**
   * Throw the server's refusal when `res` is not ok; otherwise do nothing.
   *
   * @param res - the response to check
   */
  public async ensureOk(res: Response): Promise<void> {
    if (!res.ok) {
      throw await this.problemError(res);
    }
  }

  /**
   * What to show for a caught error: the API's own words if it refused,
   * otherwise `fallback`.
   *
   * @param error - whatever was caught
   * @param fallback - the sentence to show for anything that is not a refusal
   * @returns the text to show
   */
  public problemText(error: unknown, fallback: string): string {
    return error instanceof ProblemError ? error.message : fallback;
  }
}
