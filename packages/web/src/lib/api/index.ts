/**
 * @packageDocumentation
 *
 * How the app's REST endpoints are written, with two exports.
 *
 * - {@link ApiController}: a route file mounts one. Each HTTP method is an
 *   `.on({...})` that says what to read (query, body, a page of a list), what to
 *   do and how to answer; the controller reads and checks the request, calls
 *   `handle` with the typed result and builds the response. See the example in
 *   `controller.ts`.
 * - {@link ApiError}: how anything an endpoint calls refuses (`throw
 *   ApiError.notFound('domain')`). The controller turns it into the RFC 9457
 *   problem document; anything else thrown becomes a 500.
 *
 * Paging, body reading, entity tags and the response shapes are inside the
 * controller. Nothing here imports from any other part of the app.
 */
export { ApiController } from './controller';
export { ApiError } from './error';
export type { Slice } from './paging';
