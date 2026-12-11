/**
 * @packageDocumentation
 *
 * Checks a value against a Zod schema, or a hand-written check that says what is
 * wrong, and refuses with the 400 that lists what is wrong. The wording depends on
 * where the value came from: a query string gives one line of text, a JSON body
 * gives a message and a list of errors.
 */

import { ApiError } from './error';
import type { z } from 'zod';

/** Where the value came from, which sets how a refusal is worded. */
export type Source = 'query' | 'body';

/** The outcome of a hand-written check. */
export type Parsed<T> =
  | {
      /**
       *
       */
      readonly ok: true; /**
       *
       */
      readonly value: T;
    }
  | {
      /**
       *
       */
      readonly ok: false; /**
       *
       */
      readonly errors: readonly string[];
    };

/** A Zod schema, or a function that checks a value and says what is wrong with it. */
export type Parse<T> =
  z.ZodType<T> | ((raw: Readonly<Record<string, unknown>>) => Parsed<T>);

/**
 * Check a value, or throw the 400 that says what is wrong with it. Each Zod
 * problem is written as `path: message`, and a root problem as `value: message`.
 *
 * @typeParam T - the checked value
 * @param parse - the schema or the check
 * @param raw - the value
 * @param source - where the value came from
 * @param invalid - the message of a body refusal
 * @returns the checked value, with extra object members removed
 */
export function checked<T>(
  parse: Parse<T>,
  raw: Readonly<Record<string, unknown>>,
  source: Source,
  invalid = 'The request is not valid.',
): T {
  const outcome =
    typeof parse === 'function' ? parse(raw) : outcomeOf(parse, raw);
  if (outcome.ok) {
    return outcome.value;
  }
  throw source === 'body'
    ? ApiError.badRequest(invalid, outcome.errors)
    : ApiError.badRequest(outcome.errors.join(' '));
}

/**
 * Run a Zod schema and give its outcome in the shape of a hand-written check.
 *
 * @param schema - the schema
 * @param raw - the value
 * @returns the checked value, or each problem as `path: message`
 */
function outcomeOf<T>(schema: z.ZodType<T>, raw: unknown): Parsed<T> {
  const result = schema.safeParse(raw);
  return result.success
    ? { ok: true, value: result.data }
    : {
        ok: false,
        errors: result.error.issues.map(
          (issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`,
        ),
      };
}
