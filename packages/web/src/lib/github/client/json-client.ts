/**
 * @packageDocumentation
 *
 * A minimal JSON-over-HTTP client: build the URL, fetch through an injected
 * `fetch`, read the body once, and decode it with a Zod schema. Every outcome
 * (HTTP error, invalid JSON, schema mismatch, success) comes back as a
 * {@link Result}, never a throw, so a service client built on this is a thin
 * map of (path, query, schema) to typed results.
 */

import type { ZodType } from 'zod';

import type { Result } from './result';

/** One request: a path appended to the base URL, optional query and fetch init. */
export interface JsonRequest {
  /** Appended to the client's base address. */
  readonly path: string;
  /** Query parameters to add to the address. */
  readonly query?: Readonly<Record<string, string>>;
  /** Fetch options: method, headers and body. */
  readonly init?: RequestInit;
}

/** Sends JSON requests to one base URL and decodes responses with Zod. */
export class JsonClient {
  /**
   * Make a client for one base address.
   *
   * @param baseUrl - what every request path is appended to
   * @param fetcher - the `fetch` to send through
   */
  public constructor(
    private readonly baseUrl: string,
    private readonly fetcher: typeof fetch = globalThis.fetch,
  ) {}

  /**
   * Fetch `req` and decode the body with `schema`.
   *
   * @param req - the request
   * @param schema - what the body must look like
   * @returns the decoded value, or why not
   */
  public async request<T>(
    req: JsonRequest,
    schema: ZodType<T>,
  ): Promise<Result<T>> {
    try {
      const target = new URL(this.baseUrl + req.path);
      const url = req.query
        ? new URL(`?${new URLSearchParams(req.query).toString()}`, target)
        : target;
      return await this.decode(await this.fetcher(url, req.init), schema);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        raw: '',
      };
    }
  }

  /**
   * Read a response once and decode it, keeping its status on every outcome.
   *
   * @param response - the response
   * @param schema - what the body must look like
   * @returns the outcome
   */
  private async decode<T>(
    response: Response,
    schema: ZodType<T>,
  ): Promise<Result<T>> {
    const { status, ok } = response;
    const raw = await response.text();
    if (!ok) {
      return { ok: false, error: `http ${status}`, raw, status };
    }
    try {
      const decoded = schema.safeParse(JSON.parse(raw));
      return decoded.success
        ? { ok: true, value: decoded.data, raw, status }
        : { ok: false, error: decoded.error.message, raw, status };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        raw,
        status,
      };
    }
  }
}
