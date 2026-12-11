/**
 * @packageDocumentation
 *
 * The part that the API, webhook and MCP libraries share, and nothing else. A
 * library answers a request in the same four steps: it says who is calling
 * (`Auth`), checks what the request carries (`checked`, `jsonObjectOf`), runs a
 * handler (`Handle`, which is called with `{ input, caller }`) and writes the
 * answer. `Pipeline` runs those four steps in that order and turns a refusal
 * into a response.
 *
 * A refusal is either an {@link ApiError}, which is sent as an RFC 9457 problem
 * document (`application/problem+json`), or a `Response` thrown as it is. Anything
 * else that is thrown becomes a 500 problem document, so no stack trace or
 * internal message reaches a caller.
 *
 * ```ts
 * import { ApiError } from '@/lib/endpoint';
 * import type { Auth } from '@/lib/endpoint';
 *
 * const session: Auth<{ readonly userId: number }> = {
 *   authenticate(request) {
 *     const id = readSession(request);
 *     if (id === undefined) {
 *       throw ApiError.unauthorized();
 *     }
 *     return { userId: id };
 *   },
 * };
 * ```
 *
 * The libraries themselves are `lib/api`, `lib/webhooks` and `lib/mcp`. They
 * import this package and nothing from one another.
 */

export { ApiError } from './error';
export type { ProblemExtra } from './problem';
export { problemResponse } from './problem';
export type { Problem } from './problem';
export { problemFor } from './answer';
export { checked } from './check';
export type { Parse, Parsed, Source } from './check';
export { DEFAULT_MAX_BODY_BYTES, jsonObjectOf } from './body';
export type { BodyOptions } from './body';
export { Pipeline } from './pipeline';
export type { Gate, Stages } from './pipeline';
export type { Auth, Params } from './auth';
export type { Call, Handle, RouteContext, RouteHandler } from './handler';
