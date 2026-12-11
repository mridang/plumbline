import { NOT_BLANK } from './keywords';
import { characters, nameOf } from './words';
import type { JsonSchema } from './keywords';
import type { Path } from './words';

/** How many unknown argument names one sentence spells out before it says "and N more". */
const UNKNOWN_NAMES_SHOWN = 5;
/**
 * The problems with a string against `minLength`, `maxLength` and `pattern`.
 *
 * @param schema - the schema
 * @param value - the text
 * @param subject - what the value is called in messages
 * @returns what is wrong with the text
 */
export function stringProblems(
  schema: JsonSchema,
  value: string,
  subject: string,
): readonly string[] {
  // JSON Schema counts characters as code points, not UTF-16 units.
  const length = value.match(/./gsu)?.length ?? 0;
  return [
    ...(schema.minLength !== undefined && length < schema.minLength
      ? [`${subject} must be at least ${characters(schema.minLength)} long.`]
      : []),
    ...(schema.maxLength !== undefined && length > schema.maxLength
      ? [
          `${subject} must be at most ${characters(schema.maxLength)} long (it is ${length}).`,
        ]
      : []),
    ...(schema.pattern !== undefined &&
    !new RegExp(schema.pattern, 'u').test(value)
      ? [
          schema.pattern === NOT_BLANK
            ? `${subject} must not be blank.`
            : `${subject} must match the pattern ${schema.pattern}.`,
        ]
      : []),
  ];
}
/**
 * The problems with a number against `minimum` and `maximum`.
 *
 * @param schema - the schema
 * @param value - the number
 * @param subject - what the value is called in messages
 * @returns what is wrong with the number
 */
export function numberProblems(
  schema: JsonSchema,
  value: number,
  subject: string,
): readonly string[] {
  return [
    ...(schema.minimum !== undefined && value < schema.minimum
      ? [`${subject} must be at least ${schema.minimum} (it is ${value}).`]
      : []),
    ...(schema.maximum !== undefined && value > schema.maximum
      ? [`${subject} must be at most ${schema.maximum} (it is ${value}).`]
      : []),
  ];
}
/**
 * One sentence for all the keys an object may not have: a few of them by name,
 * the count of the rest, and the accepted names once. One sentence per key would
 * let a request with a hundred thousand keys make a reply of tens of megabytes.
 *
 * @param unknown - the keys the schema does not know
 * @param known - the keys it does
 * @param path - where the object sits
 * @param root - what the whole value is called
 * @returns the problem, when there are keys the schema does not know
 */
export function unknownKeysProblem(
  unknown: readonly string[],
  known: readonly string[],
  path: Path,
  root: string,
): readonly string[] {
  if (unknown.length === 0) {
    return [];
  }
  const shown = unknown
    .slice(0, UNKNOWN_NAMES_SHOWN)
    .map((key) => nameOf([...path, key], root));
  const rest = unknown.length - shown.length;
  const names =
    rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
  return [
    `${names} ${unknown.length === 1 ? 'is not an argument' : 'are not arguments'} of this tool (it accepts: ${known.join(', ') || 'none'}).`,
  ];
}
