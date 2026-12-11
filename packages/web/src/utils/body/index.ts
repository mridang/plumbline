/**
 * @packageDocumentation
 *
 * Reading a body without trusting its size. A request or a response from
 * someone else can be any length, and a Worker has 128 MB of memory, so a body
 * is read in pieces and cut off, with the connection dropped, once it passes the
 * limit. Everything that reads a body with a limit uses this one reader.
 *
 * The folder has three parts. `chunks` reads the raw pieces of a stream within a
 * limit and decodes them as text. `result` holds the answers a read can give
 * (`ok`, `too-large`, `unparseable` or `unreadable`). `reader` holds
 * {@link BodyReader}, which reads a whole request body as text, JSON or a form
 * within its limit: it refuses a body that announces itself as too large
 * without reading a byte, and drops a chunked or lying one the moment it passes
 * the limit. Use the shared {@link bodies} instance.
 *
 * ```ts
 * import { bodies } from '@/utils/body';
 *
 * async function readInput(request: Request): Promise<unknown> {
 *   const body = await bodies.json(request, 16 * 1024);
 *   if (body.kind === 'too-large') {
 *     throw new Error('the body is over 16 KB');
 *   }
 *   if (body.kind === 'unparseable') {
 *     throw new Error('the body is not JSON');
 *   }
 *   return body.value;
 * }
 * ```
 */
export type { BodyChunks } from './chunks';
export { decodeChunks, readChunks } from './chunks';
export type { FormBody, JsonBody, TextBody } from './result';
export { BodyReader, bodies } from './reader';
