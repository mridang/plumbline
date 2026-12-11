/**
 * @packageDocumentation
 *
 * Writes the answer of an operation: what `handle` returned becomes JSON with the
 * right status, `Location`, `ETag` and headers; a page of a list is `{ self, next,
 * items }`; nothing is a 204 (or a 404 when the operation names what is missing);
 * a `Response` is sent as it is.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

import { entityTag } from './etag';
import { ApiError } from './error';
import { paging } from './paging';
import type { Erased } from './definition';

/** Where the next page starts: the key and id of the last item of this one. */
class CursorModel extends Model({ key: z.string(), id: z.string() }) {}

/** A page of already-made items. */
class SliceModel extends Model({
  items: z.array(
    z.custom<object>((item) => typeof item === 'object' && item !== null),
  ),
  next: CursorModel.schema.optional(),
}) {}

/**
 * The response for a page of a list.
 *
 * @param definition - the operation
 * @param output - the page
 * @param headers - the headers to send
 * @param url - the request's address
 * @param base - the app's public origin
 * @returns the response
 */
function pageResponse<Caller>(
  definition: Erased<Caller>,
  output: unknown,
  headers: Headers,
  url: URL,
  base: string,
): Response {
  const slice = SliceModel.schema.parse(output);
  const query = new URLSearchParams(url.search);
  if (slice.next) {
    query.set('cursor', paging.encodeCursor(slice.next));
  }
  return Response.json(
    {
      self: `${base}${url.pathname}${url.search}`,
      ...(slice.next
        ? { next: `${base}${url.pathname}?${query.toString()}` }
        : {}),
      items: definition.view
        ? slice.items.map((item) => definition.view?.(item))
        : slice.items,
    },
    { headers },
  );
}

/**
 * Turn what an operation produced into the response.
 *
 * @param definition - the operation
 * @param output - what `handle` returned
 * @param request - the request
 * @param origin - the app's public origin, which absolute links are built on
 * @returns the response
 */
export async function respond<Caller>(
  definition: Erased<Caller>,
  output: unknown,
  request: Request,
  origin: string | undefined,
): Promise<Response> {
  if (output instanceof Response) {
    return output;
  }
  const url = new URL(request.url);
  const base = origin ?? url.origin;
  const headers = new Headers(definition.headers);
  if (definition.list) {
    return pageResponse(definition, output, headers, url, base);
  }
  if (output === undefined || output === null) {
    if (definition.missing) {
      throw ApiError.notFound(definition.missing);
    }
    return new Response(null, { status: 204, headers });
  }
  const wire: unknown = definition.view ? definition.view(output) : output;
  const path = definition.location?.(output);
  if (path !== undefined) {
    headers.set('Location', `${base}${path}`);
  }
  if (definition.etag) {
    headers.set('ETag', await entityTag(JSON.stringify(wire)));
  }
  const created =
    typeof definition.created === 'function'
      ? definition.created(output)
      : definition.created;
  return Response.json(wire, { status: created ? 201 : 200, headers });
}
