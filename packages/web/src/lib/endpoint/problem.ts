/**
 * @packageDocumentation
 *
 * The RFC 9457 problem document (`application/problem+json`) that every refusal
 * of an endpoint is sent as. Its type, title, status, detail and extra members
 * come from the refusal; `Cache-Control: no-store` is always sent.
 */

/** What a problem document may carry besides its type, title and status. */
export interface ProblemExtra {
  /** One line for each thing wrong with the request. */
  readonly errors?: readonly string[];
  /** Extra response headers. */
  readonly headers?: Readonly<Record<string, string>>;
}

/** What a refusal's problem document is made of. */
export interface Problem {
  /** The kind of problem, a path such as `/problems/not-found`. */
  readonly type: string;
  /** A short name for the kind of problem. */
  readonly title: string;
  /** The HTTP status. */
  readonly status: number;
  /** What went wrong this time. */
  readonly detail?: string;
  /** Extra members and headers. */
  readonly extra: ProblemExtra;
}

/**
 * The problem document as a response.
 *
 * @param problem - the refusal
 * @returns the response to send
 */
export function problemResponse(problem: Problem): Response {
  return Response.json(
    {
      type: problem.type,
      title: problem.title,
      status: problem.status,
      ...(problem.detail ? { detail: problem.detail } : {}),
      ...(problem.extra.errors && problem.extra.errors.length > 0
        ? { errors: problem.extra.errors }
        : {}),
    },
    {
      status: problem.status,
      headers: {
        'Content-Type': 'application/problem+json',
        'Cache-Control': 'no-store',
        ...problem.extra.headers,
      },
    },
  );
}
