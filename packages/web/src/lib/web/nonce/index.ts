/**
 * @packageDocumentation
 *
 * The one-time numbers (nonces) a Content Security Policy names. A
 * {@link NonceSource} makes one for each response; {@link RandomNonceSource} is
 * the usual source, 16 random bytes written as base64. A page kept at the edge
 * is shared by many visitors, so {@link NonceRefresher} gives each copy a fresh
 * nonce, swapped into its scripts and its policy header, before it is served.
 *
 * The folder holds `source.ts` (the interface), `bytes.ts` (where random bytes
 * come from), `random.ts` (the usual source), and `refresher.ts`.
 *
 * @example
 * ```ts
 * import { NonceRefresher, RandomNonceSource } from '@/lib/web/nonce';
 *
 * const nonce = new RandomNonceSource().generate();
 * const fresh = await new NonceRefresher().refresh(stored, nonce, policy);
 * ```
 */

export { RandomNonceSource } from './random';
export { NonceRefresher } from './refresher';
export type { NonceSource } from './source';
