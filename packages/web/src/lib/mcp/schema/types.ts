import type { JsonType } from './keywords';

/**
 * Whether `value` is of the JSON type `type`.
 *
 * @param type - the schema type
 * @param value - the value to test
 * @returns `true` when `value` is of the JSON type `type`
 */
export function hasType(type: JsonType, value: unknown): boolean {
  switch (type) {
    case 'string': {
      return typeof value === 'string';
    }
    case 'number': {
      return typeof value === 'number' && Number.isFinite(value);
    }
    case 'integer': {
      return typeof value === 'number' && Number.isInteger(value);
    }
    case 'boolean': {
      return typeof value === 'boolean';
    }
    case 'array': {
      return Array.isArray(value);
    }
    case 'object': {
      return isJsonObject(value);
    }
    case 'null': {
      return value === null;
    }
    // no default
  }
}
/**
 * Whether a value is a JSON object (not an array and not null).
 *
 * @param value - a parsed JSON value
 * @returns `true` when the value is a JSON object
 */
export function isJsonObject(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
