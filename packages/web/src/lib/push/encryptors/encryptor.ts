/**
 * @packageDocumentation
 *
 * What it takes to encrypt a push message for one recipient: the request, the result and the interface an encryptor has.
 */

/**
 * Result of encrypting a payload: the bytes to POST and the salt and key used.
 *
 * @public
 */
export interface EncryptedPayload {
  /** Full RFC 8188 body: header followed by ciphertext. */
  readonly body: Uint8Array;
  /** Server's ephemeral public key (uncompressed point). */
  readonly serverPublicKey: Uint8Array;
  /** 16-byte random salt embedded in the body header. */
  readonly salt: Uint8Array;
}

/**
 * What encrypting for one recipient needs.
 *
 * @public
 */
export interface EncryptionRequest {
  /** The message bytes. */
  readonly plaintext: Uint8Array;
  /** The recipient's public key (`p256dh`), base64url. */
  readonly subscriberPublicKey: string;
  /** The recipient's auth secret, base64url. */
  readonly subscriberAuth: string;
}

/**
 * Encrypts a message for one push recipient.
 *
 * @public
 */
export interface PayloadEncryptor {
  /**
   * Encrypt `request.plaintext` for the recipient it names.
   *
   * @param request - the incoming request
   * @returns the bytes to post, with the salt and key used
   */
  encrypt(request: EncryptionRequest): Promise<EncryptedPayload>;
}
