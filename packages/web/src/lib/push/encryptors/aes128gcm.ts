/**
 * @packageDocumentation
 *
 * Web Push payload encryption (RFC 8291, `aes128gcm` content-encoding). The recipient subscription gives us a P-256 public key (`p256dh`) and a 16-byte auth secret. We generate a fresh server key pair for this one message, derive the content-encryption key and nonce from the ECDH secret and the auth secret with HKDF, encrypt with AES-128-GCM and prepend the RFC 8188 header.
 */

import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import { InvalidSubscriptionError } from '../errors';
import type { KeyPairSource, RandomSource } from '../sources/random';
import type { Hkdf } from './hkdf';
import type {
  EncryptedPayload,
  EncryptionRequest,
  PayloadEncryptor,
} from './encryptor';

/**
 * Encrypts with `aes128gcm` as RFC 8291 describes.
 *
 * @public
 */
export class Aes128GcmEncryptor implements PayloadEncryptor {
  /**
   * Make an encryptor.
   *
   * @param randomSource - where the salt comes from
   * @param keyPairs - where the message's key pair comes from
   * @param hkdf - the HKDF the two key derivations run on
   */
  public constructor(
    private readonly randomSource: RandomSource,
    private readonly keyPairs: KeyPairSource,
    private readonly hkdf: Hkdf,
  ) {}

  /**
   * Encrypt `plaintext` for a single Web Push recipient. The shape matches what
   * browsers expect when the body is sent with `Content-Encoding: aes128gcm`.
   *
   * The first HKDF (RFC 8291 section 3.3) combines the subscriber's auth secret with
   * the ECDH secret. The content-encryption key (16 bytes) and nonce (12 bytes)
   * then come from RFC 8188. The 0x02 byte is the single-record padding delimiter;
   * with one record and no extra padding it is the only padding byte needed. The
   * header is the RFC 8188 layout: salt (16) || record size (4, big-endian) ||
   * key id length (1) || key id (the server public key).
   *
   * @param request - the incoming request
   * @returns the bytes to post, with the salt and key used
   */
  public async encrypt(request: EncryptionRequest): Promise<EncryptedPayload> {
    const subPubBytes = this.decode(request.subscriberPublicKey, 'p256dh');
    const subAuth = this.decode(request.subscriberAuth, 'auth');

    const serverKeyPair = await this.keyPairs.generate();
    const serverJwk = await crypto.subtle.exportKey(
      'jwk',
      serverKeyPair.publicKey,
    );
    if (serverJwk.x === undefined || serverJwk.y === undefined) {
      throw new Error('JWK is missing x/y coordinates');
    }
    const serverPub = buffers.concat(
      new Uint8Array([0x04]),
      base64.decodeUrl(serverJwk.x),
      base64.decodeUrl(serverJwk.y),
    );

    const subPubKey = await crypto.subtle
      .importKey(
        'raw',
        buffers.source(subPubBytes),
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        [],
      )
      .catch(() => {
        throw new InvalidSubscriptionError(
          'The subscription public key is not a P-256 point',
        );
      });
    const sharedSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: subPubKey },
        serverKeyPair.privateKey,
        256,
      ),
    );

    const authInfo = buffers.concat(
      new TextEncoder().encode('WebPush: info'),
      new Uint8Array([0x00]),
      subPubBytes,
      serverPub,
    );
    const prkKey = await this.hkdf.derive(subAuth, sharedSecret, authInfo, 32);

    const salt = this.randomSource.bytes(SALT_BYTES);

    const cek = await this.hkdf.derive(
      salt,
      prkKey,
      buffers.concat(
        new TextEncoder().encode('Content-Encoding: aes128gcm'),
        new Uint8Array([0x00]),
      ),
      16,
    );
    const nonce = await this.hkdf.derive(
      salt,
      prkKey,
      buffers.concat(
        new TextEncoder().encode('Content-Encoding: nonce'),
        new Uint8Array([0x00]),
      ),
      12,
    );

    const padded = buffers.concat(request.plaintext, new Uint8Array([0x02]));
    const cekKey = await crypto.subtle.importKey(
      'raw',
      buffers.source(cek),
      { name: 'AES-GCM' },
      false,
      ['encrypt'],
    );
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: buffers.source(nonce) },
        cekKey,
        buffers.source(padded),
      ),
    );

    const rs = Uint8Array.of(
      Math.floor(RECORD_SIZE / 2 ** 24) % 256,
      Math.floor(RECORD_SIZE / 2 ** 16) % 256,
      Math.floor(RECORD_SIZE / 2 ** 8) % 256,
      RECORD_SIZE % 256,
    );
    const header = buffers.concat(
      salt,
      rs,
      new Uint8Array([serverPub.length]),
      serverPub,
    );

    return {
      body: buffers.concat(header, ciphertext),
      serverPublicKey: serverPub,
      salt,
    };
  }

  /**
   * A base64url key or secret as bytes. Refuses one that is not base64url, naming
   * which part of the subscription it was.
   *
   * @param value - base64url text
   * @param name - what it is, for the error
   * @returns the decoded bytes
   */
  public decode(value: string, name: string): Uint8Array {
    try {
      return base64.decodeUrl(value);
    } catch {
      throw new InvalidSubscriptionError(
        `The subscription ${name} is not base64url`,
      );
    }
  }
}

/** The size of one record: the whole message is a single record of at most this. */
const RECORD_SIZE = 4096;

/** Length of the random salt, in bytes. */
const SALT_BYTES = 16;
