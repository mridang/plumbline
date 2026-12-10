/**
 * @packageDocumentation
 *
 * Checking the arguments of a tool call before anything runs.
 *
 * Arguments arrive as untrusted JSON. A check has four parts: the envelope has
 * to be an object at all, the looser spellings the tool forgives are put right,
 * what is left is measured against the schema the catalogue advertises, and
 * then against the zod schema that was derived from, which fills in defaults
 * and applies the checks no keyword covers. The first is a malformed request
 * and is thrown; the rest are mistakes an assistant can correct and come back
 * as a refusal naming each problem.
 */

import { jsonSchema } from '../schema/schema';
import { toolResults } from './results';
import { toolArgs } from './args';
import { InvalidToolArgumentsError } from './errors';
import type { ToolResult } from './results';
import type { JsonSchema } from '../schema/schema';
import type { AnyMcpTool, ToolArgs } from './tool';

/** Arguments that fit the schema, or the refusal to answer with instead. */
export type CheckedArguments =
  | {
      /** The arguments, checked. */
      readonly args: ToolArgs;
      /** The error result to send instead. */
      readonly refusal?: undefined;
    }
  | {
      /** The arguments, checked. */
      readonly args?: undefined;
      /** The error result to send instead. */
      readonly refusal: ToolResult<never>;
    };

/**
 * Measures a call's arguments against the tool it names.
 *
 * The MCP specification files input validation under tool execution errors
 * rather than protocol errors, so that a host shows the model what to correct;
 * a refusal from here is therefore an `isError` result rather than a throw.
 */
export class ArgumentChecker {
  /**
   * Check the arguments of one call.
   *
   * Omitted arguments count as none, so a schema can say what is required.
   * When both an alias and its canonical name are present nothing is renamed
   * and the schema refuses the alias, because guessing which the caller meant
   * would be worse than saying so.
   * @param tool - The tool the call named.
   * @param rawArgs - The `arguments` of the call, untrusted.
   * @returns The corrected arguments, or the refusal to answer with.
   * @throws {InvalidToolArgumentsError} If `arguments` is not an object at all,
   *   which is a malformed request rather than a mistaken call.
   */
  check(tool: AnyMcpTool, rawArgs?: unknown): CheckedArguments {
    const given = rawArgs === undefined ? {} : rawArgs;
    if (!jsonSchema.isJsonObject(given)) {
      throw new InvalidToolArgumentsError(['`arguments` must be an object.']);
    }
    const args = toolArgs.canonicalArguments(given, tool.spellings);
    const schema = tool.inputSchema;
    const problems = jsonSchema.validateJson(schema, args, 'The arguments');
    if (problems.length > 0) {
      return { refusal: this.#refusal(tool.name, problems, schema) };
    }
    const parsed = tool.input.safeParse(args);
    return parsed.success
      ? { args: parsed.data }
      : {
          refusal: this.#refusal(
            tool.name,
            parsed.error.issues.map(
              (issue) =>
                `${issue.path.join('.') || 'The arguments'}: ${issue.message}.`,
            ),
            schema,
          ),
        };
  }

  /**
   * The refusal to answer with, naming each problem and what the tool takes.
   *
   * @param name - the tool called
   * @param problems - what is wrong with the arguments
   * @param schema - the JSON Schema
   * @returns the error result naming the problems
   */
  #refusal(
    name: string,
    problems: readonly string[],
    schema: JsonSchema,
  ): ToolResult<never> {
    return toolResults.errorResult(
      `Invalid arguments for ${name}: ${problems.join(' ')} ${jsonSchema.describeArguments(schema)}`,
    );
  }
}
