/**
 * @packageDocumentation
 *
 * Writing the response for an endpoint: what `handle` returned becomes JSON
 * with the right status, `Location` and `ETag`, a page of a list, a 204, or a
 * response sent as it is.
 */

import { z } from 'zod';

import { entityTag } from './etag';
import { ApiError } from './error';
import { paging } from './paging';
import type { Op } from './endpoint';

/** A page of already-made items. */
const SliceSchema = z.object({
  items: z.array(
    z.custom<object>((item) => typeof item === 'object' && item !== null),
  ),
  next: z.object({ key: z.string(), id: z.string() }).optional(),
});

/**
 * The response for a page of a list: `{ self, next, items }`.
 *
 * @param op - the endpoint
 * @param slice - the page
 * @param headers - the headers to send
 * @param url - the request's address
 * @param origin - the app's public origin
 * @returns the response
 */
function pageResponse<Ctx>(
  op: Op<Ctx>,
  slice: z.infer<typeof SliceSchema>,
  headers: Headers,
  url: URL,
  origin: string,
): Response {
  const query = new URLSearchParams(url.search);
  if (slice.next) {
    query.set('cursor', paging.encodeCursor(slice.next));
  }
  return Response.json(
    {
      self: `${origin}${url.pathname}${url.search}`,
      ...(slice.next
        ? { next: `${origin}${url.pathname}?${query.toString()}` }
        : {}),
      items: op.view ? slice.items.map((item) => op.view?.(item)) : slice.items,
    },
    { headers },
  );
}

/**
 * Turn what an endpoint produced into the response.
 *
 * @param op - the endpoint
 * @param output - what `handle` returned
 * @param request - the request
 * @param origin - the app's public origin, which absolute links are built on
 * @returns the response
 */
export async function render<Ctx>(
  op: Op<Ctx>,
  output: unknown,
  request: Request,
  origin: string | undefined,
): Promise<Response> {
  if (output instanceof Response) {
    return output;
  }
  const url = new URL(request.url);
  const base = origin ?? url.origin;
  const headers = new Headers(op.headers);
  if (op.list) {
    return pageResponse(op, SliceSchema.parse(output), headers, url, base);
  }
  if (output === undefined || output === null) {
    if (op.missing) {
      throw ApiError.notFound(op.missing);
    }
    return new Response(null, { status: 204, headers });
  }
  const wire: unknown = op.view ? op.view(output) : output;
  const path = op.location?.(output);
  if (path !== undefined) {
    headers.set('Location', `${base}${path}`);
  }
  if (op.etag) {
    headers.set('ETag', await entityTag(JSON.stringify(wire)));
  }
  const created =
    typeof op.created === 'function' ? op.created(output) : op.created;
  return Response.json(wire, { status: created ? 201 : 200, headers });
}
