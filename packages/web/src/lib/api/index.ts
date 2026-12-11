/**
 * @packageDocumentation
 *
 * A REST API, written as operations: one per HTTP method. An {@link Api} is built
 * with its auth (`authenticate` says who is calling, and is given the path's
 * dynamic segments), registers each method with `.on(method, definition)`, and
 * exports `.handlers()` from the route file.
 *
 * Each request runs the same pipeline: refuse over a limit, authenticate, read and
 * check the input (the query for `GET` and `DELETE`, the JSON body for the others),
 * check the precondition (`If-Match`), handle, and write the answer. `handle` is
 * called with `{ input, caller, page, request }`. A definition states its answer
 * with options rather than code: `view` maps what is sent, `created` and `location`
 * answer 201, `missing` answers 404, `etag` sends an `ETag`, `list` pages with
 * `?limit` and `?cursor` and answers `{ self, next, items }`, and `headers` are
 * sent with every answer. A refusal is an {@link ApiError}, which is answered as an
 * RFC 9457 problem document; anything else thrown is a 500.
 *
 * ```ts
 * import { z } from 'zod';
 * import { Api, ApiError } from '@/lib/api';
 * import { Model } from '@/lib/core';
 *
 * class Size extends Model({ size: z.coerce.number() }) {}
 *
 * const widgets = new Api({
 *   auth: { authenticate: (request, params) => whoIs(request, params) },
 * }).on('GET', {
 *   input: Size.schema,
 *   handle: async ({ input, caller }) => {
 *     const widget = await findWidget(caller.uid, input.size);
 *     if (!widget) {
 *       throw ApiError.notFound('widget');
 *     }
 *     return widget;
 *   },
 *   etag: true,
 * });
 *
 * // app/api/widgets/[id]/route.ts
 * export const { GET } = widgets.handlers();
 * ```
 *
 * `whoIs` and `findWidget` stand for the app's own code.
 */
export { ApiError } from './error';
export type { Slice } from './slice';
export { Api } from './api';
export type { ApiOptions } from './options';
export type { Call, Definition, Item } from './definition';
export type { HttpMethod } from './method';
