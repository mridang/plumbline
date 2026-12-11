/**
 * @packageDocumentation
 *
 * Reads a request for an operation: its query (`GET` and `DELETE`) or its JSON
 * body (the other methods), checked the way the operation declared, and the page
 * a list asks for. An operation with no `input` reads nothing, and a body is not
 * parsed for it. Path segments are not input: they reach `authenticate`.
 */

import { checked, jsonObjectOf } from '@/lib/endpoint';
import { pageOf } from './page';
import type { PageRequest } from './page';
import type { Erased } from './definition';
import type { HttpMethod } from './method';

/** The methods whose input is a JSON body. */
const BODY_METHODS: ReadonlySet<HttpMethod> = new Set(['POST', 'PUT', 'PATCH']);

/** What reading a request gives the handler. */
export interface Read {
  /** The checked input, or null when the operation declares none. */
  readonly input: unknown;
  /** The page asked for. */
  readonly page: PageRequest;
  /** The request itself. */
  readonly request: Request;
}

/**
 * Read a request for an operation: the checked input, the page a list asks for,
 * and the request itself.
 *
 * @param method - the request's method
 * @param definition - the operation, whose input schema checks what is read
 * @param request - the request; its JSON body is read for a method that takes one
 * @returns what the handler is called with
 */
export async function readRequest<Caller>(
  method: HttpMethod,
  definition: Erased<Caller>,
  request: Request,
): Promise<Read> {
  const search = new URL(request.url).searchParams;
  const page = pageOf(definition.list ? search : new URLSearchParams());
  if (!definition.input) {
    return { input: null, page, request };
  }
  if (BODY_METHODS.has(method)) {
    const body = await jsonObjectOf(request, definition.body);
    return {
      input: checked(definition.input, body, 'body', definition.body?.invalid),
      page,
      request,
    };
  }
  const own = [...search].filter(
    ([name]) => !(definition.list && (name === 'limit' || name === 'cursor')),
  );
  return {
    input: checked(definition.input, Object.fromEntries(own), 'query'),
    page,
    request,
  };
}
