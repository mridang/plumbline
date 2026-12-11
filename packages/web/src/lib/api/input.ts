/**
 * @packageDocumentation
 *
 * Builds the input of an API operation from one request. A `POST`, `PUT` or
 * `PATCH` reads its input from the JSON body; a `GET` or `DELETE` reads it from
 * the query string. Path parameters are added last, so a body or query value
 * cannot replace the segment the URL names.
 */

import { checked, jsonObjectOf } from '@/lib/endpoint';
import type { z } from 'zod';

import type { HttpMethod } from './method';

/** The methods whose input is a JSON body. */
const BODY_METHODS: ReadonlySet<HttpMethod> = new Set(['POST', 'PUT', 'PATCH']);

/**
 * Read and check the input of one request.
 *
 * @param request - the request
 * @param method - its method
 * @param params - the dynamic segments of its path
 * @param schema - the input schema
 * @returns the checked input
 */
export async function inputOf<S extends z.ZodType>(
  request: Request,
  method: HttpMethod,
  params: Readonly<Record<string, string>>,
  schema: S,
): Promise<z.output<S>> {
  if (BODY_METHODS.has(method)) {
    const body = await jsonObjectOf(request);
    return checked(schema, { ...body, ...params }, 'body');
  }
  const query = Object.fromEntries(new URL(request.url).searchParams);
  return checked(schema, { ...query, ...params }, 'query');
}
