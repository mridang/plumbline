/**
 * @packageDocumentation
 *
 * The shapes a handler is written against, shared by every library: what
 * `handle` is called with (`{ input, caller }`), the function `handle` is, and
 * the route handler a Next.js route file exports.
 */

/**
 * What `handle` is called with: the input the schema checked, and the caller the
 * `Auth` returned.
 *
 * @typeParam Input - the checked input
 * @typeParam Caller - the caller
 * @public
 */
export interface Call<Input, Caller> {
  /** The input, parsed and checked by the library's schema. */
  readonly input: Input;
  /** Who is calling, as the `Auth` said. */
  readonly caller: Caller;
}

/**
 * A handler: does the work for one call and returns what it produced.
 *
 * @typeParam Input - the checked input
 * @typeParam Caller - the caller
 * @typeParam Result - what it returns
 * @public
 */
export type Handle<Input, Caller, Result> = (
  call: Call<Input, Caller>,
) => Result | Promise<Result>;

/**
 * The second argument Next.js hands a route handler: the dynamic segments of
 * the path, as a promise. Absent for a static path.
 *
 * @public
 */
export interface RouteContext {
  /** The dynamic segments, read with `await`. */
  readonly params?: Promise<Readonly<Record<string, string>>>;
}

/**
 * A route handler, as a Next.js route file exports it.
 *
 * @public
 */
export type RouteHandler = (
  request: Request,
  route?: RouteContext,
) => Promise<Response>;
