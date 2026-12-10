/**
 * @packageDocumentation
 *
 * A Model Context Protocol server toolkit, self-contained: the tool catalogue and registry, argument reading, JSON Schema validation, and the invoker, each a class behind an interface. It imports nothing from any other part of the app.
 */
export { ToolCatalogue } from './registry/catalogue';
export type { FailureExplainer } from './failures';
export { ToolInvoker } from './server/invoker';
export { NOT_BLANK } from './schema/schema';
export type { JsonSchema } from './schema/schema';
export { ToolRegistry } from './registry/registry';
export type { NameOf } from './registry/registry';
export { toolResults } from './tool/results';
export type { ToolResult } from './tool/results';
export { ReadWriteScopes } from './scopes';
export { toolArgs } from './tool/args';
export {
  BackendFailureError,
  InvalidToolArgumentsError,
  UnknownToolError,
} from './tool/errors';
export { McpTool, READS, toolEffects } from './tool/tool';
export type { ArgumentSpellings, ToolAnnotations, ToolArgs } from './tool/tool';
export { jsonSchema } from './schema/schema';
