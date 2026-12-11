/**
 * @packageDocumentation
 *
 * The JSON request layer that both GitHub clients use. {@link JsonClient} sends a
 * request to one base address, decodes the body with a Zod schema, and returns a
 * {@link Result}. It never throws for a failed call: a failure is `ok: false` with
 * the message, the raw body and the HTTP status when there was one.
 *
 * ```ts
 * import { z } from 'zod';
 * import { JsonClient } from '@/lib/github';
 *
 * const json = new JsonClient('https://api.github.com', fetch);
 * const result = await json.request(
 *   { path: '/meta' },
 *   z.object({ hooks: z.array(z.string()) }),
 * );
 * if (result.ok) {
 *   console.log(result.value.hooks);
 * }
 * ```
 */

export { JsonClient } from './json';
export type { JsonRequest } from './json';
export type { Failed, Result, Succeeded } from './result';
