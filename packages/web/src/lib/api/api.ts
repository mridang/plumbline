/**
 * @packageDocumentation
 *
 * A REST API made of operations, one per HTTP method. Each is registered with
 * `.on(method, definition)`, which returns a new object with the method added:
 * a method registered twice, or one that is not an HTTP method, does not compile.
 * `.handlers()` then gives the route handlers a Next.js route file exports, one
 * for each method that was registered.
 */

import { Pipeline } from '@/lib/endpoint';
import { inputOf } from './input';
import { respond } from './output';
import type { z } from 'zod';

import type { Auth, Handle, RouteHandler } from '@/lib/endpoint';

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
}

/**
 * One operation: its input, its output and the handler.
 *
 * @typeParam I - the input schema
 * @typeParam O - the output schema
 * @typeParam Caller - who is calling
 * @public
 */
export interface Definition<I extends z.ZodType, O extends z.ZodType, Caller> {
  /** Checks the input, from the query (GET, DELETE) or the JSON body (others). */
  readonly input: I;
  /** Checks what `handle` returns; extra members are removed. */
  readonly output: O;
  /** Does the work. */
  readonly handle: Handle<z.output<I>, Caller, z.input<O>>;
}

/** An operation with its types erased, as the table holds it. */
interface Erased<Caller> {
  /**
   *
   */
  readonly input: z.ZodType;
  /**
   *
   */
  readonly output: z.ZodType;
  /**
   *
   */
  readonly handle: Handle<unknown, Caller, unknown>;
}

/**
 * The route handler for one operation.
 *
 * @param method - the method it answers
 * @param auth - who is calling
 * @param definition - the operation
 * @returns the route handler
 */
function handlerFor<Caller>(
  method: HttpMethod,
  auth: Auth<Caller>,
  definition: Erased<Caller>,
): RouteHandler {
  const pipeline = new Pipeline<Caller, unknown, unknown>({
    authenticate: async (request) => auth.authenticate(request),
    read: async (request, route) =>
      inputOf(request, method, (await route.params) ?? {}, definition.input),
    handle: definition.handle,
    write: (output) => respond(definition.output, output),
  });
  return async (request, route) => pipeline.run(request, route);
}

/**
 * A REST API. Build it with its auth, register each method with `.on`, and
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
   * @param options - the auth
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
  public on<K extends HttpMethod, I extends z.ZodType, O extends z.ZodType>(
    method: Exclude<K, keyof Routes>,
    definition: Definition<I, O, Caller>,
  ): Api<Caller, Routes & Record<K, Definition<I, O, Caller>>> {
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
  public handlers(): { readonly [K in keyof Routes]: RouteHandler } {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the keys are exactly the methods registered in Routes
    return Object.fromEntries(
      Array.from(this.table, ([method, definition]) => [
        method,
        handlerFor(method, this.options.auth, definition),
      ]),
    ) as { readonly [K in keyof Routes]: RouteHandler };
  }
}
