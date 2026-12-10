/**
 * @packageDocumentation
 *
 * Reading a request for an endpoint: its query, its page and its JSON body,
 * each checked the way the endpoint declared. A request that does not pass is
 * refused by throwing an {@link ApiError}; the controller answers it.
 */

import { z } from 'zod';

import { bodies } from '@/utils/body';
import { ApiError } from './error';
import { paging } from './paging';
import type { CursorPosition } from './paging';
import type { Call, BodySpec, Op, PageRequest, Parse } from './endpoint';

/** The most a request body may weigh unless an endpoint says otherwise. */
const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/**
 * Order two texts as code points.
 *
 * @param a - the first
 * @param b - the second
 * @returns negative, zero or positive
 */
function order(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  // eslint-disable-next-line sonarjs/strings-comparison -- text is ordered by code point on purpose: the cursor order must not depend on a collator
  return a < b ? -1 : 1;
}

/**
 * Order two places in a list by key, then id.
 *
 * @param a - the first place
 * @param b - the second place
 * @returns negative, zero or positive
 */
function byPosition(a: CursorPosition, b: CursorPosition): number {
  return order(a.key, b.key) || order(a.id, b.id);
}

/**
 * Check a value, or throw the 400 that says what is wrong with it.
 *
 * @param parse - the check
 * @param raw - the value
 * @param invalid - what to say when it is refused
 * @param listed - whether to list what is wrong apart from the message; a query's problems are the message
 * @returns the checked value
 */
function checked<T>(
  parse: Parse<T>,
  raw: Readonly<Record<string, unknown>>,
  invalid: string,
  listed = true,
): T {
  if (typeof parse === 'function') {
    const result = parse(raw);
    if (result.ok) {
      return result.value;
    }
    throw listed
      ? ApiError.badRequest(invalid, result.errors)
      : ApiError.badRequest(result.errors.join(' '));
  }
  const result = parse.safeParse(raw);
  if (result.success) {
    return result.data;
  }
  const errors = result.error.issues.map(
    (issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`,
  );
  throw listed
    ? ApiError.badRequest(invalid, errors)
    : ApiError.badRequest(errors.join(' '));
}

/**
 * Read the page asked for: `limit` and `cursor`.
 *
 * @param query - the query parameters
 * @returns the page
 */
function pageOf(query: URLSearchParams): PageRequest {
  const limit = paging.parseLimit(query.get('limit'));
  const cursor = query.get('cursor');
  const after = cursor === null ? undefined : paging.decodeCursor(cursor);
  if (cursor !== null && !after) {
    throw ApiError.badRequest('cursor: not one this API handed out.');
  }
  return {
    limit,
    ...(after ? { after } : {}),
    slice: (sorted, position, compare = byPosition) =>
      paging.sliceAfter(sorted, position, compare, after, limit),
  };
}

/**
 * Read and check the JSON body of a request.
 *
 * @param request - the request
 * @param spec - how the endpoint reads it
 * @returns the checked body
 */
async function bodyOf<B>(request: Request, spec: BodySpec<B>): Promise<B> {
  const accepted = ['application/json', ...(spec.mediaTypes ?? [])];
  // Only the media type matters; parameters such as `charset` are ignored.
  const [essence = ''] = (request.headers.get('content-type') ?? '').split(';');
  if (!accepted.includes(essence.trim().toLowerCase())) {
    throw ApiError.unsupportedMediaType(accepted.join(' or '));
  }
  const maxBytes = spec.maxBytes ?? DEFAULT_MAX_BODY_BYTES;
  const body = await bodies.json(request, maxBytes);
  switch (body.kind) {
    case 'too-large': {
      throw new ApiError(
        413,
        '/problems/payload-too-large',
        'Payload too large',
        `The request body must be at most ${Math.round(maxBytes / 1024)} KiB.`,
      );
    }
    case 'unparseable': {
      throw ApiError.badRequest('The request body is not valid JSON.');
    }
    case 'ok': {
      break;
    }
    default: {
      return body satisfies never;
    }
  }
  const object = JsonObject.safeParse(body.value);
  if (!object.success) {
    throw ApiError.badRequest(
      spec.notObject ?? 'The body must be a JSON object.',
    );
  }
  return checked(
    spec.parse,
    object.data,
    spec.invalid ?? 'The request is not valid.',
  );
}

/**
 * Read everything an endpoint asked for from a request.
 *
 * @param op - the endpoint
 * @param request - the request
 * @param ctx - the context the controller made
 * @returns what `handle` is called with
 */
export async function readCall<Ctx>(
  op: Op<Ctx>,
  request: Request,
  ctx: Ctx,
): Promise<Call<Ctx, unknown, unknown>> {
  const search = new URL(request.url).searchParams;
  const own = [...search].filter(
    ([name]) => !(op.list && (name === 'limit' || name === 'cursor')),
  );
  return {
    ctx,
    request,
    page: pageOf(op.list ? search : new URLSearchParams()),
    query: op.query
      ? checked(
          op.query,
          Object.fromEntries(own),
          'The query is not valid.',
          false,
        )
      : undefined,
    body: op.body ? await bodyOf(request, op.body) : undefined,
  };
}
