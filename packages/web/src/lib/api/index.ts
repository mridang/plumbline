/**
 * @packageDocumentation
 *
 * How the app's REST endpoints are written, with two exports.
 *
 * - {@link ApiController}: a route file mounts one. Each HTTP method is an
 *   `.on({...})` that says what to read (query, body, a page of a list), what to
 *   do and how to answer; the controller reads and checks the request, calls
 *   `handle` with the typed result and builds the response. See the example in
 *   `controller.ts`.
 * - {@link ApiError}: how anything an endpoint calls refuses (`throw
 *   ApiError.notFound('domain')`). The controller turns it into the RFC 9457
 *   problem document; anything else thrown becomes a 500.
 *
 * Paging, body reading, entity tags and the response shapes are inside the
 * controller. Nothing here imports from any other part of the app.
 *
 * ## The new API: `Api`
 *
 * {@link Api} is the same job written the way the webhook and MCP libraries
 * are. Build it with its auth, register each HTTP method with `.on(method,
 * definition)`, and export `.handlers()`. Each method is an operation with an
 * `input` schema, an `output` schema and a `handle`, which is called with
 * `{ input, caller }`. `input` is the checked query string for `GET` and
 * `DELETE`, and the checked JSON body for `POST`, `PUT` and `PATCH`; path
 * parameters are added last, so they win over a query or body value of the same
 * name. The output is parsed with its schema, so members it does not name are
 * removed. Registering a method twice, or a method that is not an HTTP method,
 * does not compile, and `.handlers()` only has the methods that were registered.
 * Refusals are the same {@link ApiError} and the same problem documents as the
 * controller above. A `handle` that returns nothing is answered with 204.
 *
 * ```ts
 * import { z } from 'zod';
 * import { Api, ApiError } from '@/lib/api';
 *
 * const widgets = new Api({ auth: { authenticate: (request) => whoIs(request) } })
 *   .on('GET', {
 *     input: z.object({ id: z.string() }),
 *     output: z.object({ id: z.string(), name: z.string() }),
 *     handle: async ({ input, caller }) => {
 *       const widget = await findWidget(caller.uid, input.id);
 *       if (!widget) {
 *         throw ApiError.notFound('widget');
 *       }
 *       return widget;
 *     },
 *   });
 *
 * // app/api/widgets/[id]/route.ts
 * export const { GET } = widgets.handlers();
 * ```
 *
 * `whoIs` and `findWidget` stand for the app's own code. A `handle` refuses by
 * throwing, as above; what it returns must match the output schema.
 */
export { ApiController } from './controller';
export { ApiError } from './error';
export type { Slice } from './paging';
export { Api } from './api';
export type { ApiOptions } from './api';
export type { Call, Definition, Item } from './definition';
export type { HttpMethod } from './method';
