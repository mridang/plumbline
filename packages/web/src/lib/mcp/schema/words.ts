import { intl } from '@/utils/intl';
import type { JsonType } from './keywords';

/** Where in the arguments a value sits: `[]` is the arguments themselves. */
export type Path = readonly (string | number)[];

/** Splits a name into the characters a person sees. */
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The longest a property name is quoted in a message; a hostile key can be a megabyte long. */
const NAME_QUOTE_LIMIT = 40;
/**
 * A type as it reads in a sentence: "a whole number", "text".
 *
 * @param type - a JSON Schema type
 * @returns the type, in words
 */
export function typeWords(type: JsonType): string {
  switch (type) {
    case 'string': {
      return 'text';
    }
    case 'number': {
      return 'a number';
    }
    case 'integer': {
      return 'a whole number';
    }
    case 'boolean': {
      return 'true or false';
    }
    case 'array': {
      return 'a list';
    }
    case 'object': {
      return 'an object';
    }
    case 'null': {
      return 'null';
    }
    // no default
  }
}
/**
 * What a value actually is, for "must be X, not Y".
 *
 * @param value - the value found
 * @returns what the value is, in words
 */
export function actualWords(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'a list';
  }
  switch (typeof value) {
    case 'string': {
      return 'text';
    }
    case 'number': {
      // `JSON.parse('1e400')` is Infinity: a number that is not one a schema can mean.
      return Number.isFinite(value) ? 'a number' : 'an out-of-range number';
    }
    case 'boolean': {
      return 'true or false';
    }
    case 'object': {
      return 'an object';
    }
    default: {
      return typeof value;
    }
  }
}
/**
 * A property name as it is quoted in a message, cut short when it is absurdly long.
 *
 * @param key - a property name
 * @returns the key, quoted
 */
export function quotedKey(key: string): string {
  const letters = Array.from(GRAPHEMES.segment(key), ({ segment }) => segment);
  return letters.length > NAME_QUOTE_LIMIT
    ? `${letters.slice(0, NAME_QUOTE_LIMIT).join('')}…`
    : key;
}
/**
 * The path as a name an assistant can find in its call: `limit`, `images[2]`, `a.b`.
 *
 * @param path - where the value sits
 * @param root - what the whole value is called
 * @returns what the value is called in messages
 */
export function nameOf(path: Path, root: string): string {
  if (path.length === 0) {
    return root;
  }
  const text = path.reduce<string>((soFar, part) => {
    if (typeof part === 'number') {
      return `${soFar}[${part}]`;
    }
    return soFar ? `${soFar}.${quotedKey(part)}` : quotedKey(part);
  }, '');
  return `\`${text}\``;
}
/**
 * "1 character", "2 characters".
 *
 * @param n - the count
 * @returns a count of characters, in words
 */
export function characters(n: number): string {
  return intl.countOf(n, 'character');
}
/**
 * "1 item", "2 items".
 *
 * @param n - the count
 * @returns a count of items, in words
 */
export function items(n: number): string {
  return intl.countOf(n, 'item');
}
