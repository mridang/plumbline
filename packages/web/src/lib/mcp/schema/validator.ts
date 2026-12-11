import type { JsonSchema } from './keywords';

/**
 * The operations of {@link JsonSchemaValidation}.
 *
 * @public
 */
export interface JsonSchemaValidator {
  /**
   * Whether a value is a JSON object (not an array and not null).
   *
   * @param value - a parsed JSON value
   * @returns `true` when the value is a JSON object
   */
  isJsonObject(value: unknown): value is Readonly<Record<string, unknown>>;
  /**
   * Check `value` against `schema` and say what is wrong with it.
   * @param schema - The schema, in the supported subset (see the file comment).
   * @param value - The parsed JSON to check.
   * @param root - How to refer to the value itself in a message; the arguments of a
   * tool call are "The arguments".
   * @returns One sentence per problem, empty when the value is valid. At most
   * {@link PROBLEMS_SHOWN} are spelled out, then a last sentence says how many
   * more there were, so a hostile request cannot make a reply of any size.
   */
  validateJson(
    schema: JsonSchema,
    value: unknown,
    root?: string,
  ): readonly string[];
  /**
   * Every keyword used anywhere in a schema that the checker neither acts on nor
   * treats as an annotation. A schema that returns anything here is partly
   * unchecked, so a test requires this to be empty for every tool.
   *
   * @param schema - a JSON Schema
   * @returns the schema keywords the validator does not check
   */
  unsupportedKeywords(schema?: unknown): readonly string[];
  /**
   * The arguments a schema accepts, as one line an assistant can follow:
   * "The arguments are: limit, cursor." Required ones are marked, so a refusal
   * can say both what was wrong and what the tool takes.
   *
   * @param schema - the JSON Schema of the arguments
   * @returns the arguments, in words
   */
  describeArguments(schema: JsonSchema): string;
}
