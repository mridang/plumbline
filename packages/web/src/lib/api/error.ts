/**
 * @packageDocumentation
 *
 * How an endpoint refuses. Throw an {@link ApiError} from anywhere an endpoint
 * runs (its `handle`, a guard it calls, a helper it uses) and the controller
 * answers with the matching RFC 9457 problem document. Anything else that is
 * thrown becomes a plain 500.
 *
 * ```ts
 * throw ApiError.notFound('domain');
 * throw ApiError.rateLimited('Try again in a minute.', 60);
 * throw new ApiError(503, '/problems/not-configured', 'Not set up', 'GitHub is not set up here.');
 * ```
 */

/** What a problem document may carry besides its type, title and status. */
export interface ProblemExtra {
  /** One line for each thing wrong with the request. */
  readonly errors?: readonly string[];
  /** Extra response headers. */
  readonly headers?: Readonly<Record<string, string>>;
}

/** A refusal that the controller turns into a problem response. */
export class ApiError extends Error {
  /**
   * Make a refusal.
   *
   * @param status - the HTTP status
   * @param type - the problem type, a path such as `/problems/not-found`
   * @param title - a short name for the kind of problem
   * @param detail - what went wrong this time
   * @param extra - the list of errors and extra headers
   */
  public constructor(
    public readonly status: number,
    public readonly type: string,
    public readonly title: string,
    public readonly detail?: string,
    public readonly extra: ProblemExtra = {},
  ) {
    super(detail ?? title);
    this.name = 'ApiError';
  }

  /**
   * Nobody is signed in.
   *
   * @returns the 401
   */
  public static unauthorized(): ApiError {
    return new ApiError(
      401,
      '/problems/unauthorized',
      'Unauthorized',
      'Sign in first.',
    );
  }

  /**
   * The caller may not do this.
   *
   * @param detail - why not
   * @returns the 403
   */
  public static forbidden(detail: string): ApiError {
    return new ApiError(403, '/problems/forbidden', 'Forbidden', detail);
  }

  /**
   * There is no such thing.
   *
   * @param what - what was asked for, such as `domain`
   * @returns the 404
   */
  public static notFound(what: string): ApiError {
    return new ApiError(
      404,
      '/problems/not-found',
      'Not found',
      `No such ${what}.`,
    );
  }

  /**
   * The request is not valid.
   *
   * @param detail - what is wrong
   * @param errors - one line for each thing wrong
   * @returns the 400
   */
  public static badRequest(
    detail: string,
    errors?: readonly string[],
  ): ApiError {
    return new ApiError(400, '/problems/bad-request', 'Bad request', detail, {
      ...(errors ? { errors } : {}),
    });
  }

  /**
   * The caller is going too fast.
   *
   * @param detail - what to tell them
   * @param retryAfterSeconds - how long until they may try again
   * @returns the 429
   */
  public static rateLimited(
    detail: string,
    retryAfterSeconds: number,
  ): ApiError {
    return new ApiError(
      429,
      '/problems/rate-limited',
      'Too many requests',
      detail,
      { headers: { 'Retry-After': String(retryAfterSeconds) } },
    );
  }

  /**
   * The resource changed since the caller last read it.
   *
   * @returns the 412
   */
  public static preconditionFailed(): ApiError {
    return new ApiError(
      412,
      '/problems/precondition-failed',
      'Precondition failed',
      'The resource changed since you last read it. Fetch it again and retry.',
    );
  }

  /**
   * The request body is in a media type the endpoint does not read.
   *
   * @param expected - what to send instead
   * @returns the 415
   */
  public static unsupportedMediaType(expected: string): ApiError {
    return new ApiError(
      415,
      '/problems/unsupported-media-type',
      'Unsupported media type',
      `Send the request body as ${expected}.`,
    );
  }

  /**
   * The problem document, as a response.
   *
   * @returns the response to send
   */
  public toResponse(): Response {
    return Response.json(
      {
        type: this.type,
        title: this.title,
        status: this.status,
        ...(this.detail ? { detail: this.detail } : {}),
        ...(this.extra.errors && this.extra.errors.length > 0
          ? { errors: this.extra.errors }
          : {}),
      },
      {
        status: this.status,
        headers: {
          'Content-Type': 'application/problem+json',
          'Cache-Control': 'no-store',
          ...this.extra.headers,
        },
      },
    );
  }
}

/**
 * The response for something an endpoint threw: an {@link ApiError} is its own
 * problem document; anything else is `otherwise`, or a plain 500 that says
 * nothing about the cause.
 *
 * @param error - what was thrown
 * @param otherwise - another way to answer what is not an {@link ApiError}
 * @returns the response
 */
export function problemFor(
  error: unknown,
  otherwise?: (error: unknown) => Response,
): Response {
  return error instanceof ApiError
    ? error.toResponse()
    : (otherwise?.(error) ??
        new ApiError(
          500,
          '/problems/internal',
          'Internal server error',
          'Something went wrong.',
        ).toResponse());
}
