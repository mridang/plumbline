/**
 * @packageDocumentation
 *
 * The outcome of one API call: the decoded value, or a typed failure, always
 * with the raw body and (where there was a response) the HTTP status. Callers
 * branch on `ok`; a client never throws for an HTTP or decode error.
 */

/** A call that worked. */
export interface Succeeded<T> {
  /** Always true: the call worked. */
  readonly ok: true;
  /** The decoded answer. */
  readonly value: T;
  /** The body as it came. */
  readonly raw: string;
  /** The HTTP status. */
  readonly status: number;
}

/** A call that failed. */
export interface Failed {
  /** Always false: the call failed. */
  readonly ok: false;
  /** Why it failed. */
  readonly error: string;
  /** The body as it came, when there was one. */
  readonly raw: string;
  /** The HTTP status, when there was a response. */
  readonly status?: number;
}

/** A successful or failed API call. */
export type Result<T> = Succeeded<T> | Failed;
