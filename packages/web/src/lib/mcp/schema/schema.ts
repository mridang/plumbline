import {
  ANNOTATION_KEYWORDS,
  CHECKED_KEYWORDS,
  PROBLEMS_SHOWN,
} from './keywords';
import { problemsAt } from './problems';
import { isJsonObject } from './types';
import type { JsonSchema } from './keywords';
import type { JsonSchemaValidator } from './validator';

/**
 * Validates tool arguments against a tool's JSON Schema.
 *
 * @public
 */
/**
 * Checks a value against a JSON Schema, and says in words what is wrong with it. The schema is the one an assistant reads in `tools/list`; the checks are the ones the SDK does not do itself.
 */
export class JsonSchemaValidation implements JsonSchemaValidator {
  /**
   * Whether a value is a JSON object (not an array and not null).
   *
   * @param value - a parsed JSON value
   * @returns `true` when the value is a JSON object
   */
  public isJsonObject(
    value: unknown,
  ): value is Readonly<Record<string, unknown>> {
    return isJsonObject(value);
  }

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
  public validateJson(
    schema: JsonSchema,
    value: unknown,
    root = 'The value',
  ): readonly string[] {
    const problems = problemsAt(schema, value, [], root);
    return problems.length > PROBLEMS_SHOWN
      ? [
          ...problems.slice(0, PROBLEMS_SHOWN),
          `…and ${problems.length - PROBLEMS_SHOWN} more problems.`,
        ]
      : problems;
  }

  /**
   * Every keyword used anywhere in a schema that the checker neither acts on nor
   * treats as an annotation. A schema that returns anything here is partly
   * unchecked, so a test requires this to be empty for every tool.
   *
   * @param schema - a JSON Schema
   * @returns the schema keywords the validator does not check
   */
  public unsupportedKeywords(schema?: unknown): readonly string[] {
    if (!this.isJsonObject(schema)) {
      return [];
    }
    return Object.entries(schema).flatMap(([key, sub]) => {
      const unknown =
        CHECKED_KEYWORDS.has(key) || ANNOTATION_KEYWORDS.has(key) ? [] : [key];
      // Only these three hold further schemas; the rest hold plain values.
      if (key === 'properties' && this.isJsonObject(sub)) {
        return [
          ...unknown,
          ...Object.values(sub).flatMap((item) =>
            this.unsupportedKeywords(item),
          ),
        ];
      }
      if (key === 'items') {
        return [...unknown, ...this.unsupportedKeywords(sub)];
      }
      if (key === 'anyOf' && Array.isArray(sub)) {
        return [
          ...unknown,
          ...sub.flatMap((item) => this.unsupportedKeywords(item)),
        ];
      }
      return unknown;
    });
  }

  /**
   * The arguments a schema accepts, as one line an assistant can follow:
   * "The arguments are: limit, cursor." Required ones are marked, so a refusal
   * can say both what was wrong and what the tool takes.
   *
   * @param schema - the JSON Schema of the arguments
   * @returns the arguments, in words
   */
  public describeArguments(schema: JsonSchema): string {
    const required = new Set(schema.required);
    const names = Object.keys(schema.properties ?? {}).map((key) =>
      required.has(key) ? `${key} (required)` : key,
    );
    return names.length > 0
      ? `The arguments are: ${names.join(', ')}.`
      : 'This tool takes no arguments.';
  }
}

/**
 * The shared JsonSchemaValidation.
 *
 * @public
 */
export const jsonSchema = new JsonSchemaValidation();
