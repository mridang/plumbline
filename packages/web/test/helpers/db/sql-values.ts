/**
 * @packageDocumentation
 *
 * The values a test binds to a SQLite statement, checked when they are bound.
 * A value SQLite cannot store (a boolean, an object) fails the test at the
 * point it is bound, rather than being passed on as a cast.
 */

import { z } from 'zod';

const SqlInputValueSchema = z.union([
  z.null(),
  z.string(),
  z.number(),
  z.bigint(),
  z.custom<NodeJS.ArrayBufferView>((value) => ArrayBuffer.isView(value)),
]);

/**
 * The bound parameters of a statement, each one a value SQLite stores.
 *
 * @param params - the values to bind, in order
 * @returns the same values, checked
 */
export function sqlInputValues(
  params: readonly unknown[],
): z.infer<typeof SqlInputValueSchema>[] {
  return z.array(SqlInputValueSchema).parse(params);
}
