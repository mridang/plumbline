import { items, nameOf, actualWords, typeWords } from './words';
import { hasType, isJsonObject } from './types';
import { numberProblems, stringProblems, unknownKeysProblem } from './leaf';
import type { Path } from './words';
import type { JsonSchema } from './keywords';

/**
 * The problems with a list: its length, then each entry against `items`.
 *
 * @param schema - the schema
 * @param value - the array
 * @param path - where the value sits
 * @param root - what the whole value is called
 * @returns what is wrong with the array
 */
export function arrayProblems(
  schema: JsonSchema,
  value: readonly unknown[],
  path: Path,
  root: string,
): readonly string[] {
  const subject = nameOf(path, root);
  return [
    ...(schema.minItems !== undefined && value.length < schema.minItems
      ? [`${subject} must have at least ${items(schema.minItems)}.`]
      : []),
    ...(schema.maxItems !== undefined && value.length > schema.maxItems
      ? [
          `${subject} must have at most ${items(schema.maxItems)} (it has ${value.length}).`,
        ]
      : []),
    ...(schema.items
      ? value.flatMap((entry, index) =>
          problemsAt(schema.items ?? {}, entry, [...path, index], root),
        )
      : []),
  ];
}
/**
 * The problems with an object: required keys, unknown keys, then each known key.
 *
 * @param schema - the schema
 * @param value - the object
 * @param path - where the value sits
 * @param root - what the whole value is called
 * @returns what is wrong with the object
 */
export function objectProblems(
  schema: JsonSchema,
  value: Readonly<Record<string, unknown>>,
  path: Path,
  root: string,
): readonly string[] {
  const properties = schema.properties ?? {};
  const known = Object.keys(properties);
  return [
    ...(schema.required ?? [])
      .filter((key) => !Object.hasOwn(value, key) || value[key] === undefined)
      .map((key) => `${nameOf([...path, key], root)} is required.`),
    ...(schema.additionalProperties === false
      ? unknownKeysProblem(
          Object.keys(value).filter((key) => !Object.hasOwn(properties, key)),
          known,
          path,
          root,
        )
      : []),
    ...Object.entries(properties).flatMap(([key, sub]) =>
      Object.hasOwn(value, key) && value[key] !== undefined
        ? problemsAt(sub, value[key], [...path, key], root)
        : [],
    ),
  ];
}
/**
 * The problems with a value against `anyOf`: none if any branch accepts it.
 *
 * @param branches - the schemas it may match any of
 * @param value - the value
 * @param path - where the value sits
 * @param root - what the whole value is called
 * @returns what is wrong, when no branch matches
 */
export function anyOfProblems(
  branches: readonly JsonSchema[],
  value: unknown,
  path: Path,
  root: string,
): readonly string[] {
  const attempts = branches.map((branch) =>
    problemsAt(branch, value, path, root),
  );
  return attempts.some((problems) => problems.length === 0)
    ? []
    : [
        `${nameOf(path, root)} matches none of the accepted forms: ${attempts
          .map((problems) => problems.join(' '))
          .join(' or ')}`,
      ];
}
/**
 * The problems with a value against a schema, found at `path`.
 *
 * @param schema - the schema
 * @param value - the value
 * @param path - where the value sits
 * @param root - what the whole value is called
 * @returns what is wrong with the value
 */
export function problemsAt(
  schema: JsonSchema,
  value: unknown,
  path: Path,
  root: string,
): readonly string[] {
  const subject = nameOf(path, root);
  const types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length > 0 && !types.some((type) => hasType(type, value))) {
    return [
      `${subject} must be ${types.map(typeWords).join(' or ')}, not ${actualWords(value)}.`,
    ];
  }
  return [
    ...(schema.enum && !schema.enum.some((option) => Object.is(option, value))
      ? [`${subject} must be one of: ${schema.enum.join(', ')}.`]
      : []),
    ...('const' in schema && !Object.is(schema.const, value)
      ? [`${subject} must be ${JSON.stringify(schema.const)}.`]
      : []),
    ...(typeof value === 'string'
      ? stringProblems(schema, value, subject)
      : []),
    ...(typeof value === 'number'
      ? numberProblems(schema, value, subject)
      : []),
    ...(Array.isArray(value) ? arrayProblems(schema, value, path, root) : []),
    ...(isJsonObject(value) ? objectProblems(schema, value, path, root) : []),
    ...(schema.anyOf ? anyOfProblems(schema.anyOf, value, path, root) : []),
  ];
}
