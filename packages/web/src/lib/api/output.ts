/**
 * @packageDocumentation
 *
 * Writes the answer of an API operation. The output is parsed with the
 * operation's schema, so members the schema does not name are removed before
 * anything is sent. A missing output (`undefined`) is a 204 with no body.
 */

import type { z } from 'zod';

/**
 * The response for an operation's output.
 *
 * @param schema - the output schema
 * @param output - what the handler returned
 * @returns the response: JSON with 200, or 204 with no body
 */
export function respond(schema: z.ZodType, output: unknown): Response {
  const value: unknown = schema.parse(output);
  return value === undefined
    ? new Response(null, { status: 204 })
    : Response.json(value);
}
