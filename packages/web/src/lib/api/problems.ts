/**
 * @packageDocumentation
 *
 * Error responses for the REST API, as RFC 9457 problem details
 * (`application/problem+json`) — every 4xx and 5xx the API sends has this shape.
 * `type` is a relative URI naming the kind of problem; it identifies the problem
 * and need not be resolvable. Details are written for API clients and never
 * include stack traces or internals.
 *
 * These build plain `Response`s, so the module is a pure library with no
 * framework dependency; the controller framework in `core/api` returns them
 * unchanged.
 */

/** The members of a problem document. */
export interface ProblemBody {
  /** The URI of the problem type. */
  readonly type: string;
  /** A short summary of the problem type. */
  readonly title: string;
  /** The HTTP status code. */
  readonly status: number;
  /** An explanation specific to this occurrence. */
  readonly detail?: string;
  /** Extension member: per-field validation messages. */
  readonly errors?: readonly string[];
}

/**
 * Build a problem response (RFC 9457).
 *
 * @param status - the HTTP status code
 * @param type - the URI of the problem type
 * @param title - a short summary of the problem type
 * @param detail - an explanation specific to this occurrence
 * @param extra - per-field errors and extra response headers
 * @param extra.errors - per-field validation messages
 * @param extra.headers - extra response headers
 * @returns the response carrying the problem document
 */
export function problem(
  status: number,
  type: string,
  title: string,
  detail?: string,
  extra: {
    /**
     *
     */
    readonly errors?: readonly string[];
    /**
     *
     */
    readonly headers?: Readonly<Record<string, string>>;
  } = {},
): Response {
  const body: ProblemBody = {
    type,
    title,
    status,
    ...(detail ? { detail } : {}),
    ...(extra.errors && extra.errors.length > 0
      ? { errors: extra.errors }
      : {}),
  };
  return Response.json(body, {
    status,
    headers: {
      'Content-Type': 'application/problem+json',
      'Cache-Control': 'no-store',
      ...extra.headers,
    },
  });
}

/** The standard problems, so every route words them the same way. */
export const problems = {
  unauthorized: () =>
    problem(401, '/problems/unauthorized', 'Unauthorized', 'Sign in first.'),

  rateLimited: (detail: string, retryAfterSeconds: number) =>
    problem(429, '/problems/rate-limited', 'Too many requests', detail, {
      headers: { 'Retry-After': String(retryAfterSeconds) },
    }),

  forbidden: (detail: string) =>
    problem(403, '/problems/forbidden', 'Forbidden', detail),

  notFound: (what: string) =>
    problem(404, '/problems/not-found', 'Not found', `No such ${what}.`),

  badRequest: (detail: string, errors?: readonly string[]) =>
    problem(400, '/problems/bad-request', 'Bad request', detail, { errors }),

  unsupportedMediaType: (expected: string) =>
    problem(
      415,
      '/problems/unsupported-media-type',
      'Unsupported media type',
      `Send the request body as ${expected}.`,
    ),

  preconditionFailed: () =>
    problem(
      412,
      '/problems/precondition-failed',
      'Precondition failed',
      'The resource changed since you last read it. Fetch it again and retry.',
    ),
};
