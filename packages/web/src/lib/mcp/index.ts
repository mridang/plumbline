/**
 * @packageDocumentation
 *
 * A Model Context Protocol server toolkit, self-contained: the tool catalogue and registry, argument reading, JSON Schema validation, and the invoker, each a class behind an interface. The toolkit imports nothing from any other part of the app; the server described below imports only `lib/endpoint` and the SDK.
 *
 * ## The new server: `Mcp`
 *
 * {@link Mcp} is built the same way as the REST API and the webhook endpoint. Give it an `auth`, register each tool with `.on(name, { description, input, output, handle })`, and export `.handlers()`, which is the one `POST` route the protocol uses. `handle` is called with `{ input, caller }`: `input` is the arguments, checked by the `input` Zod schema, and `caller` is what the `auth` returned. The result is parsed with the `output` schema, so members it does not name are removed, and it is sent as both text and structured content. The protocol itself (the envelope, the handshake, the tool listing) is the official SDK's `createMcpHandler`, and a new server is built for every request.
 *
 * Registering a tool name twice does not compile, and a `handle` that returns something other than the output schema does not compile either. Tool names are open strings, so there is no list of names an unknown one could be checked against.
 *
 * ```ts
 * import { z } from 'zod';
 * import { Mcp } from '@/lib/mcp';
 * import { Model } from '@/lib/core';
 *
 * class Search extends Model({ text: z.string() }) {}
 * class Found extends Model({ domains: z.array(z.string()) }) {}
 *
 * const server = new Mcp({ auth: { authenticate: (request) => whoIs(request) } })
 *   .on('search_domains', {
 *     description: 'Find the domains that match a text.',
 *     input: Search.schema,
 *     output: Found.schema,
 *     handle: async ({ input, caller }) => ({
 *       domains: await findDomains(caller.uid, input.text),
 *     }),
 *   });
 *
 * // app/mcp/route.ts
 * export const { POST } = server.handlers();
 * ```
 *
 * `whoIs` and `findDomains` stand for the app's own code.
 *
 * ## The toolkit
 *
 * The rest of this package is the hand-written toolkit the app's tools are built from.
 */
export { Mcp } from './mcp';
export type { McpOptions } from './mcp';
export type { ToolDefinition } from './definition';
export type { ServerInfo } from './sdk';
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
export { McpEndpoint, OriginPolicy, DEFAULT_MAX_BODY_BYTES } from './http';
export type {
  EndpointLogs,
  McpHttpOptions,
  Refusal,
  Token,
  TokenGuard,
} from './http';
