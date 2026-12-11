/**
 * @packageDocumentation
 *
 * Checks a value against a Zod schema, and refuses with the 400 that lists what
 * is wrong. The wording depends on where the value came from: a query string
 * gives one line of text, a JSON body gives a list of errors.
 */

import { ApiError } from './error';
import type { z } from 'zod';

/**
 * Where the value came from, which sets how a refusal is worded.
 *
 * - `query`: the 400 detail is the problems joined on one line.
 * - `body`: the 400 detail says the request is not valid, and lists each problem.
 */
export type Source = 'query' | 'body';

/**
 * Check a value, or throw the 400 that says what is wrong with it. Each problem
 * is written as `path: message`, and a root problem as `value: message`.
 *
 * @typeParam S - the schema
 * @param schema - the schema to check against
 * @param raw - the value
 * @param source - where the value came from
 * @returns the checked value, with extra object members removed
 */
export function checked<S extends z.ZodType>(
  schema: S,
  raw: unknown,
  source: Source,
): z.output<S> {
  const result = schema.safeParse(raw);
  if (result.success) {
    return result.data;
  }
  const errors = result.error.issues.map(
    (issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`,
  );
  throw source === 'body'
    ? ApiError.badRequest('The request is not valid.', errors)
    : ApiError.badRequest(errors.join(' '));
}
