/**
 * @packageDocumentation
 *
 * Reads JSON text that a test wrote or a server produced, checking its shape
 * at run time rather than asserting it. A text that is not a JSON object fails
 * the test here, with zod's message, instead of being read as the wrong type.
 */

import { z } from 'zod';

/** A JSON object: a record of any values under string keys. */
export const JsonObjectSchema = z.record(z.string(), z.unknown());

/**
 * Parse a JSON text that must be an object.
 *
 * @param text - the JSON text
 * @returns the object, with unknown values under each key
 */
export function parseJsonObject(text: string): Record<string, unknown> {
  return JsonObjectSchema.parse(JSON.parse(text));
}
