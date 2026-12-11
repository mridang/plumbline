/**
 * @packageDocumentation
 *
 * Where the random bytes and the key pairs come from. Encryption needs a fresh
 * salt and a fresh server key pair for every message. {@link RandomSource} and
 * {@link KeyPairSource} are the two interfaces, and the Web Crypto classes are
 * the real implementations. A test passes fixed values instead, so the output is
 * known in advance.
 *
 * ```ts
 * import { WebCryptoKeyPairSource, WebCryptoRandomSource } from '@/lib/push';
 *
 * const salt = new WebCryptoRandomSource().bytes(16);
 * const pair = await new WebCryptoKeyPairSource().generate();
 * ```
 */

export { WebCryptoKeyPairSource, WebCryptoRandomSource } from './webcrypto';
export type { KeyPairSource, RandomSource } from './random';
