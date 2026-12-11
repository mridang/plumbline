/**
 * @packageDocumentation
 *
 * The generic HTTP side of an MCP endpoint, shared by every app: which origins
 * may call, the order a request is refused in, and the token check (injected,
 * so an OAuth server or any other can be plugged in).
 *
 * ```ts
 * const endpoint = new McpEndpoint({
 *   origins: new OriginPolicy(['claude.ai', 'chatgpt.com']),
 *   self: (request) => appOrigin(request),
 *   guard: (request, next) => checkBearer(request, next),
 *   caller: async (token) => usersById(token.subject),
 *   server: (user) => buildServer(user),
 *   logs: { protocol: logError, guard: logError },
 * });
 * ```
 */

export { OriginPolicy } from './origins';
export { McpEndpoint } from './endpoint';
export { DEFAULT_MAX_BODY_BYTES } from './options';
export type { McpHttpOptions } from './options';
export type { EndpointLogs } from './responses';
export type { Refusal, Token, TokenGuard } from './token';
