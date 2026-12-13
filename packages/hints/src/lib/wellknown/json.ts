import type { FileIssue } from '../files/issue.js';

/** Any value JSON can hold. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue | undefined };

/** The result of parsing a JSON document: either a value or a parse error. */
interface JsonParse {
  /** The parsed value, or undefined when parsing failed. */
  value?: JsonValue;
  /** A human-readable parse error, or undefined when parsing succeeded. */
  error?: string;
}

/**
 * Parses JSON text, returning the value or a readable error instead of
 * throwing. Validators call this first so a broken document produces one
 * clear finding rather than an exception.
 */
function parseJson(text: string): JsonParse {
  try {
    const parsed: unknown = JSON.parse(text);
    return isJsonValue(parsed)
      ? { value: parsed }
      : { error: 'the value is not JSON' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: message };
  }
}

/** True when `value` is a non-null, non-array plain object. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True when `value` has the shape of a JSON value, checked all the way down. */
function isJsonValue(value: unknown): value is JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }
  return (
    isObject(value) &&
    Object.values(value).every((v) => v === undefined || isJsonValue(v))
  );
}

/** True when `value` is an array of strings. */
export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/**
 * Reports a JSON parse error as a single `error` finding, or returns the
 * parsed value. Every JSON validator opens with this so the common
 * "not valid JSON" path is identical across hints.
 */
export function parsedOrIssue(
  text: string,
  issues: FileIssue[],
): JsonValue | undefined {
  const { value, error } = parseJson(text);
  if (error !== undefined) {
    // eslint-disable-next-line functional/immutable-data -- the documented out-parameter of this helper: callers pass the list they return
    issues.push({
      severity: 'error',
      message: `The file is not valid JSON: ${error}.`,
    });
    return undefined;
  }
  return value;
}
