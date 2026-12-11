/**
 * @packageDocumentation
 *
 * What a tool is made of: its description, the Zod schemas of its input and
 * output, and the handler. A tool's name is the key it is registered under.
 */

import type { z } from 'zod';

import type { Handle } from '@/lib/endpoint';

/**
 * One tool: what it says it does, its schemas and its handler.
 *
 * @typeParam I - the input schema
 * @typeParam O - the output schema
 * @typeParam Caller - who is calling
 * @public
 */
export interface ToolDefinition<
  I extends z.ZodType,
  O extends z.ZodType,
  Caller,
> {
  /** What the tool does, as a model reads it when it chooses a tool. */
  readonly description: string;
  /** Checks the arguments; the model is told this shape. */
  readonly input: I;
  /** Checks what `handle` returns; extra members are removed. */
  readonly output: O;
  /** Does the work. */
  readonly handle: Handle<z.output<I>, Caller, z.input<O>>;
}

/**
 * A tool with its types erased, as the table holds it.
 *
 * @typeParam Caller - who is calling
 */
export interface ErasedTool<Caller> {
  /** What the tool does. */
  readonly description: string;
  /** The input schema. */
  readonly input: z.ZodType;
  /** The output schema. */
  readonly output: z.ZodType;
  /** The handler. */
  readonly handle: Handle<unknown, Caller, unknown>;
}
