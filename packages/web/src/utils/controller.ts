/**
 * @packageDocumentation
 *
 * The one pipeline every entry point of the app runs a request through: a REST
 * resource, a webhook and the MCP endpoint all have a single entry that is
 * mounted as route handlers, and several operations behind it. What differs is
 * only how the operation is picked (the HTTP method, an event header, the
 * JSON-RPC method), how the caller is checked, and how an input is read and an
 * output written. A subclass supplies those; this class runs them in order:
 *
 *   limit → dispatch → guard → decode → handle → encode
 *
 * A thrown `Response` is the answer (a refusal, a bad input); any other thrown
 * value goes to `onError`, a 500 by default.
 */

/** The HTTP methods a controller may answer. */
export type Method =
  'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';

/** The second argument Next hands a route handler: the dynamic segments, as a promise. */
export interface RouteContext {
  /** The dynamic segments, as a promise; absent for a static path. */
  readonly params?: Promise<Readonly<Record<string, string>>>;
}

/** The handler Next mounts: the request plus its optional route context. */
export type RouteHandler = (
  request: Request,
  route?: RouteContext,
) => Promise<Response>;

/** What a limiter answers: the refusal, or nothing when the request may go on. */
export type Refusal = Response | null | undefined;

/** Refuses a caller that is over a limit. */
export interface Limiter {
  /**
   * The refusal for a request, if it is over a limit.
   *
   * @param request - the incoming request
   * @returns the refusal, or nothing when the request may go on
   */
  refusal(request: Request): Promise<Refusal> | Refusal;
}

/** What every controller takes, whatever it answers. */
export interface ControllerOptions {
  /** Refuses callers over a limit, before anything else is done. */
  readonly limit?: Limiter;
  /** Maps an unexpected thrown value to a response; a 500 by default. */
  readonly onError?: (error: unknown) => Response;
}

/**
 * Runs a request through the pipeline. `Op` is one operation, `Caller` who is
 * calling, `Input` what an operation reads from the request and `Output` what
 * it produces.
 *
 * @public
 */
export abstract class Controller<Op, Caller, Input, Output> {
  /**
   * Make a controller.
   *
   * @param shared - the limit and the error mapping
   */
  protected constructor(private readonly shared: ControllerOptions = {}) {}

  /**
   * The methods the controller answers. Any other is not mounted, so Next
   * answers it 405.
   *
   * @returns the methods
   */
  protected abstract methods(): readonly Method[];

  /**
   * Pick the operation a request asks for.
   *
   * @param method - the request's method
   * @param request - the incoming request
   * @returns the operation, or the response that refuses the request
   */
  protected abstract dispatch(
    method: Method,
    request: Request,
  ): Op | Response | Promise<Op | Response>;

  /**
   * Check who is calling; throw a `Response` to refuse.
   *
   * @param op - the operation
   * @param request - the incoming request
   * @param route - what Next hands the route
   * @returns who is calling
   */
  protected abstract guard(
    op: Op,
    request: Request,
    route: RouteContext,
  ): Promise<Caller> | Caller;

  /**
   * Read what the operation needs from the request; throw a `Response` for a bad one.
   *
   * @param op - the operation
   * @param request - the incoming request
   * @param caller - who is calling
   * @returns the input
   */
  protected abstract decode(
    op: Op,
    request: Request,
    caller: Caller,
  ): Promise<Input> | Input;

  /**
   * Do the work.
   *
   * @param op - the operation
   * @param input - what `decode` read
   * @param caller - who is calling
   * @returns what the operation produced
   */
  protected abstract handle(
    op: Op,
    input: Input,
    caller: Caller,
  ): Promise<Output> | Output;

  /**
   * Write the answer.
   *
   * @param op - the operation
   * @param output - what `handle` produced
   * @param caller - who is calling
   * @param request - the incoming request
   * @returns the response
   */
  protected abstract encode(
    op: Op,
    output: Output,
    caller: Caller,
    request: Request,
  ): Promise<Response> | Response;

  /**
   * The route handlers, one per method the controller answers. Typed as a full
   * map so a route can `export const { POST } = controller.handlers()`; only
   * the methods actually answered are present.
   *
   * @returns one handler per method
   */
  public handlers(): Record<Method, RouteHandler> {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the map is typed whole so a route can destructure the one method it exports; only the registered methods are present
    return Object.fromEntries(
      this.methods().map((method): [Method, RouteHandler] => [
        method,
        async (request, route = {}) => {
          try {
            const refused = await this.shared.limit?.refusal(request);
            if (refused) {
              return refused;
            }
            const op = await this.dispatch(method, request);
            if (op instanceof Response) {
              return op;
            }
            const caller = await this.guard(op, request, route);
            const input = await this.decode(op, request, caller);
            const output = await this.handle(op, input, caller);
            return await this.encode(op, output, caller, request);
          } catch (error) {
            // A thrown response (a refusal, a bad input) is the answer.
            if (error instanceof Response) {
              return error;
            }
            return (
              this.shared.onError?.(error) ??
              new Response(null, { status: 500 })
            );
          }
        },
      ]),
    ) as Record<Method, RouteHandler>;
  }
}
