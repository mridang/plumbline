/**
 * @packageDocumentation
 *
 * A REST API made of operations, one per HTTP method. Each is registered with
 * `.on(method, definition)`, which returns a new API with the method added: a
 * method registered twice, or one that is not an HTTP method, does not compile.
 * `.handlers()` gives the route handlers a Next.js route file exports, one for
 * each method that was registered.
 *
 * Each request runs the same pipeline: refuse over a limit, authenticate (the
 * caller is what `auth` returns, and it is given the path's dynamic segments),
 * read and check the input, check the precondition, handle, and write the answer.
 */

import { Pipeline, problemFor } from '@/lib/endpoint';
import { checkPrecondition } from './etag';
import { readRequest } from './input';
import { respond } from './output';
import type { Read } from './input';
import type { Auth, Gate, RouteHandler } from '@/lib/endpoint';
import type { Definition, Erased } from './definition';
import type { HttpMethod } from './method';

/**
 * What an API is built with.
 *
 * @typeParam Caller - who is calling
 * @public
 */
export interface ApiOptions<Caller> {
  /** Says who is calling; throws to refuse. */
  readonly auth: Auth<Caller>;
  /** The app's public origin for a request, which absolute links are built on. */
  readonly origin?: (request: Request) => string;
  /** Refuses a caller over a limit, before anything else. */
  readonly limit?: Gate;
  /** Answers anything thrown that is not a refusal; a 500 by default. */
  readonly onError?: (error: unknown) => Response;
}

/**
 * The route handler for one operation.
 *
 * @param method - the method it answers
 * @param options - the API's auth, origin and limit
 * @param definition - the operation
 * @returns the route handler
 */
function handlerFor<Caller>(
  method: HttpMethod,
  options: ApiOptions<Caller>,
  definition: Erased<Caller>,
): RouteHandler {
  const pipeline = new Pipeline<Caller, Read, unknown>(
    {
      limit: options.limit,
      authenticate: async (request, params) =>
        options.auth.authenticate(request, params),
      read: async (request) => readRequest(method, definition, request),
      handle: async ({ input: read, caller }) => {
        const call = {
          input: read.input,
          caller,
          page: read.page,
          request: read.request,
        };
        if (definition.precondition) {
          await checkPrecondition(
            read.request.headers.get('if-match'),
            JSON.stringify(await definition.precondition(call)),
          );
        }
        return definition.handle(call);
      },
      write: async (output, request) =>
        respond(definition, output, request, options.origin?.(request)),
    },
    (error) => problemFor(error, options.onError),
  );
  return async (request, route) => pipeline.run(request, route);
}

/**
 * The route handlers of an API: one for each registered method. A method that was
 * not registered is `undefined`, so Next answers 405 for it.
 *
 * @typeParam Routes - the methods registered
 */
export type Handlers<Routes extends object> = {
  readonly [K in keyof Routes]: RouteHandler;
} & {
  readonly [K in Exclude<HttpMethod, keyof Routes>]?: undefined;
};

/**
 * A REST API. Build it with its options, register each method with `.on`, and
 * export `.handlers()` from the route file.
 *
 * @typeParam Caller - who is calling
 * @typeParam Routes - the methods registered so far (a type, not a value)
 * @public
 */
export class Api<Caller, Routes extends object = object> {
  /**
   * Make an API with no operations yet.
   *
   * @param options - the auth, origin and limit
   * @param table - the operations registered so far
   */
  public constructor(
    private readonly options: ApiOptions<Caller>,
    private readonly table: ReadonlyMap<HttpMethod, Erased<Caller>> = new Map(),
  ) {}

  /**
   * Register what one HTTP method does. Returns a new API; the one called is
   * not changed.
   *
   * @param method - the method, which must not be registered already
   * @param definition - the operation
   * @returns the API with the method added
   */
  public on<K extends HttpMethod, Input, Out>(
    method: Exclude<K, keyof Routes>,
    definition: Definition<Input, Caller, Out>,
  ): Api<Caller, Routes & Record<K, Definition<Input, Caller, Out>>> {
    return new Api(
      this.options,
      new Map([
        ...this.table,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- each operation's own types are erased here; handlers() runs them through the same checks, typed by the definition above
        [method, definition as unknown as Erased<Caller>],
      ]),
    );
  }

  /**
   * The route handlers, one for each registered method.
   *
   * @returns a handler for each method that was registered
   */
  public handlers(): Handlers<Routes> {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the keys are exactly the methods registered in Routes
    return Object.fromEntries(
      Array.from(this.table, ([method, definition]) => [
        method,
        handlerFor(method, this.options, definition),
      ]),
    ) as Handlers<Routes>;
  }
}
