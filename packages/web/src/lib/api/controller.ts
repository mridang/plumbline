/**
 * @packageDocumentation
 *
 * The controller of a REST endpoint. Each HTTP method is registered with
 * `.on({...})`, which says what the endpoint reads (`query`, `body`, a `list`'s
 * page), what it does (`handle`) and how the answer looks. The controller does
 * the rest, the same way every time: it reads and checks the request, calls
 * `handle` with the typed result, and turns what `handle` returns into a
 * response. A refusal is thrown as an {@link ApiError}; anything else thrown is
 * a 500.
 *
 * ```ts
 * export const widgets = new ApiController<{ uid: number }>({
 *   context: async (request) => ({ uid: await liveUid(request) }),
 * })
 *   .on({
 *     method: 'GET',
 *     list: true,                         // reads ?limit and ?cursor; answers { self, next, items }
 *     handle: async ({ ctx, page }) =>
 *       page.slice(await listWidgets(ctx.uid), (w) => ({ key: w.created_at, id: w.id })),
 *     view: widgetResource,               // turns each item into what is sent
 *   })
 *   .on({
 *     method: 'POST',
 *     body: { parse: parseNewWidget },    // a Zod schema, or a function returning { ok, value | errors }
 *     handle: async ({ ctx, body }) => createWidget(ctx.uid, body),
 *     created: true,                      // answer 201 ...
 *     location: (w) => `/api/widgets/${w.id}`, // ... with this Location
 *     view: widgetResource,
 *   });
 *
 * // app/api/widgets/route.ts
 * export const { GET, POST } = widgets.handlers();
 * ```
 *
 * What `handle` returns decides the answer: a value is sent as JSON with 200
 * (201 with `created`), nothing is a 204 (or a 404 when `missing` names what was
 * not found), a `Response` is sent as it is (a stream, say), and for a `list`
 * the page `page.slice` made or `{ items, next }` for a database that pages
 * itself.
 *
 * Write `handle` before `view`, `created` and `location`: TypeScript reads what
 * `handle` returns first, and those three are typed by it.
 */

import { Controller } from '@/utils/controller';
import { checkPrecondition } from './etag';
import { problemFor } from './error';
import { readCall } from './read';
import { render } from './write';
import type { RouteContext } from '@/utils/controller';
import type {
  ApiControllerOptions,
  Call,
  Endpoint,
  HttpMethod,
  Op,
} from './endpoint';

/**
 * Registers endpoints and mounts them as Next route handlers.
 *
 * @public
 */
export class ApiController<Ctx = Request> extends Controller<
  Op<Ctx>,
  Ctx,
  Call<Ctx, unknown, unknown>,
  unknown
> {
  /** What the controller was built with. */
  readonly #options: ApiControllerOptions<Ctx>;
  /** The registered endpoints, by method. */
  #endpoints = new Map<HttpMethod, Op<Ctx>>();

  /**
   * Make a controller.
   *
   * @param options - how to make the context, and the public origin
   */
  constructor(options: ApiControllerOptions<Ctx> = {}) {
    super({ onError: (error) => problemFor(error, options.onError) });
    this.#options = options;
  }

  /**
   * Register what one HTTP method does.
   *
   * @param endpoint - the endpoint
   * @returns the controller, to chain
   */
  on<Q = undefined, B = undefined, Out = undefined>(
    endpoint: Endpoint<Ctx, Q, B, Out>,
  ): this {
    this.#endpoints = new Map([
      ...this.#endpoints,
      [
        endpoint.method,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- each endpoint's own input and output types are erased here; the endpoint declared them and the controller only passes them through
        endpoint as unknown as Op<Ctx>,
      ],
    ]);
    return this;
  }

  /**
   * The methods that have an endpoint.
   *
   * @returns the methods
   */
  protected override methods(): readonly HttpMethod[] {
    return [...this.#endpoints.keys()];
  }

  /**
   * The endpoint for a method.
   *
   * @param method - the request's method
   * @returns the endpoint, or the 405
   */
  protected override dispatch(method: string): Op<Ctx> | Response {
    return (
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the base class hands over a method name; only the methods this controller registered ever reach it
      this.#endpoints.get(method as HttpMethod) ??
      new Response(null, { status: 405 })
    );
  }

  /**
   * Make the context.
   *
   * @param _op - the endpoint
   * @param request - the request
   * @param route - Next's route context
   * @returns the context
   */
  protected override async guard(
    _op: Op<Ctx>,
    request: Request,
    route: RouteContext,
  ): Promise<Ctx> {
    const params = (await route.params) ?? {};
    return this.#options.context
      ? this.#options.context(request, params)
      : // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- with no `context` option the request itself is the context (`Ctx` defaults to `Request`)
        (request as unknown as Ctx);
  }

  /**
   * Read and check everything the endpoint asked for.
   *
   * @param op - the endpoint
   * @param request - the request
   * @param ctx - the context
   * @returns what `handle` is called with
   */
  protected override async decode(
    op: Op<Ctx>,
    request: Request,
    ctx: Ctx,
  ): Promise<Call<Ctx, unknown, unknown>> {
    return readCall(op, request, ctx);
  }

  /**
   * Check the precondition, then do the work.
   *
   * @param op - the endpoint
   * @param call - what the request said
   * @returns what the endpoint produced
   */
  protected override async handle(
    op: Op<Ctx>,
    call: Call<Ctx, unknown, unknown>,
    // eslint-disable-next-line tslop/no-unknown-returns -- the controller erases each endpoint's own output type; the endpoint declared it
  ): Promise<unknown> {
    if (op.precondition) {
      await checkPrecondition(
        call.request.headers.get('if-match'),
        JSON.stringify(await op.precondition(call)),
      );
    }
    return op.handle(call);
  }

  /**
   * Turn what the endpoint produced into the response.
   *
   * @param op - the endpoint
   * @param output - what `handle` returned
   * @param _ctx - the context
   * @param request - the request
   * @returns the response
   */
  protected override async encode(
    op: Op<Ctx>,
    output: unknown,
    _ctx: Ctx,
    request: Request,
  ): Promise<Response> {
    return render(op, output, request, this.#options.origin?.(request));
  }
}
