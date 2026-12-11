/**
 * @packageDocumentation
 *
 * The RFC 8188 header that starts an `aes128gcm` body: the salt, the record size,
 * the length of the key id and the key id, which is the server's public key.
 */

import { buffers } from '@/utils/buffers';

/** The size of one record: the whole message is a single record of at most this. */
const RECORD_SIZE = 4096;

/**
 * The header of an `aes128gcm` body: salt (16) || record size (4, big-endian) ||
 * key id length (1) || key id (the server public key).
 *
 * @param salt - the random salt the keys were derived with
 * @param serverPublicKey - the server's public key, which is the key id
 * @returns the header bytes
 */
export function headerFor(
  salt: Uint8Array,
  serverPublicKey: Uint8Array,
): Uint8Array {
  const rs = Uint8Array.of(
    Math.floor(RECORD_SIZE / 2 ** 24) % 256,
    Math.floor(RECORD_SIZE / 2 ** 16) % 256,
    Math.floor(RECORD_SIZE / 2 ** 8) % 256,
    RECORD_SIZE % 256,
  );
  return buffers.concat(
    salt,
    rs,
    new Uint8Array([serverPublicKey.length]),
    serverPublicKey,
  );
}
