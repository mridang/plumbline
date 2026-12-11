/**
 * @packageDocumentation
 *
 * A small JSON Schema checker for the arguments of an MCP tool call.
 *
 * The MCP spec says a server must validate every tool input, and each tool
 * already publishes an `inputSchema` for exactly that. The usual library for
 * the job (ajv) builds its checkers with `new Function`, which Cloudflare
 * Workers forbid, so this is a hand-written checker for the part of JSON Schema
 * (the 2020-12 dialect, the MCP default) that our schemas use:
 *
 * - `type`, `enum`, `const`
 * - `properties`, `required`, `additionalProperties: false`
 * - `items`, `minItems`, `maxItems`
 * - `minLength`, `maxLength`, `pattern`
 * - `minimum`, `maximum`
 * - `anyOf`
 *
 * Anything else is either a harmless annotation (`description`, `title`,
 * `default`) or not supported; a test walks every tool schema and fails if one
 * uses a keyword that is neither, so a schema can never quietly go unchecked.
 * A second test checks this checker agrees with ajv on a corpus of inputs.
 *
 * Every function here is pure and returns plain data: the problems found, one
 * sentence each, written so an assistant can read them and fix its call.
 *
 * ## The parts
 *
 * `keywords` names the subset and its limits, `words` says each value and
 * name in a sentence, `types` tests a JSON type, `leaf` checks text, numbers
 * and unknown keys, `problems` walks arrays, objects and `anyOf` and
 * `schema` is the {@link JsonSchemaValidation} class that the toolkit calls.
 * The parts depend only on the ones above them in that list, so none imports
 * another in a cycle.
 *
 * ```ts
 * import { jsonSchema } from '@/lib/mcp/schema';
 *
 * const schema = {
 *   type: 'object',
 *   properties: { limit: { type: 'integer', minimum: 1 } },
 *   required: ['limit'],
 *   additionalProperties: false,
 * };
 *
 * jsonSchema.validateJson(schema, { limit: 0 });
 * // ['`limit` must be at least 1 (it is 0).']
 * ```
 */

export {
  ANNOTATION_KEYWORDS,
  CHECKED_KEYWORDS,
  NOT_BLANK,
  PROBLEMS_SHOWN,
} from './keywords';
export type { JsonSchema, JsonType } from './keywords';
export { JsonSchemaValidation, jsonSchema } from './schema';
export type { JsonSchemaValidator } from './validator';
