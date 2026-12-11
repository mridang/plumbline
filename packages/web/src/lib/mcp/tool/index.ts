/**
 * @packageDocumentation
 *
 * What an MCP tool is, and everything a tool is built from. A tool is one class
 * (`McpTool`) that carries its name, its title, its description, the zod schema
 * its arguments are checked against, the hints about its effects and the code
 * that runs. It says nothing else about itself, so a tool that forgets a part
 * does not compile.
 *
 * ## The parts
 *
 * `tool` holds the `McpTool` base class. `effects` holds the annotations a host
 * reads (`READS` for a tool that only reads, `toolEffects.writes(...)` for one
 * that changes something). `spellings` holds the argument type and the looser
 * names a tool forgives. `args` reads one argument off a call, `arguments`
 * checks a whole call against the tool's schema, `results` builds the answer
 * the assistant reads, and `errors` holds the refusals a call can end with.
 *
 * ```ts
 * import { z } from 'zod';
 * import { McpTool, READS, toolResults } from '@/lib/mcp';
 *
 * class CountItems extends McpTool<'count_items'> {
 *   readonly name = 'count_items';
 *   readonly title = 'Count items';
 *   readonly description = 'Count the characters in a text.';
 *   readonly input = z.object({ text: z.string() });
 *   readonly annotations = READS;
 *
 *   async handle(args: { text: string }) {
 *     return toolResults.textResult(`${args.text.length} characters`);
 *   }
 * }
 * ```
 */
export { McpTool } from './tool';
export type { AnyMcpTool } from './tool';
export { READS, toolEffects } from './effects';
export type { ToolAnnotations } from './effects';
export type { ArgumentSpellings, ToolArgs } from './spellings';
export { toolArgs } from './args';
export {
  BackendFailureError,
  InvalidToolArgumentsError,
  UnknownToolError,
} from './errors';
export { toolResults } from './results';
export type { ToolResult } from './results';
