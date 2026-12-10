/**
 * @packageDocumentation
 *
 * Web Push payload encryption (RFC 8291, `aes128gcm` content-encoding). The recipient subscription gives us a P-256 public key (`p256dh`) and a 16-byte auth secret. We generate a fresh server key pair for this one message, derive the content-encryption key and nonce from the ECDH secret and the auth secret with HKDF, encrypt with AES-128-GCM and prepend the RFC 8188 header.
 */

import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import {
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
} from '../random/webcrypto';
import { InvalidSubscriptionError } from '../errors';
import type { KeyPairSource, RandomSource } from '../random/random';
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
   */
  public constructor(
    private readonly randomSource: RandomSource = new WebCryptoRandomSource(),
    private readonly keyPairs: KeyPairSource = new WebCryptoKeyPairSource(),
  ) {}

  /**
   * Encrypt `plaintext` for a single Web Push recipient. The shape matches what
   * browsers expect when the body is sent with `Content-Encoding: aes128gcm`.
   *
   * @param request - the incoming request
   * @returns the bytes to post, with the salt and key used
   */
  public async encrypt(request: EncryptionRequest): Promise<EncryptedPayload> {
    const subPubBytes = this.decode(request.subscriberPublicKey, 'p256dh');
    const subAuth = this.decode(request.subscriberAuth, 'auth');

    const serverKeyPair = await this.keyPairs.generate();
    const serverPub = this.toUncompressedPoint(
      await crypto.subtle.exportKey('jwk', serverKeyPair.publicKey),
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

    // First HKDF (RFC 8291 §3.3): combine subscriber's auth + ECDH.
    const authInfo = this.joined(
      new TextEncoder().encode('WebPush: info'),
      new Uint8Array([0x00]),
      subPubBytes,
      serverPub,
    );
    const prkKey = await this.hkdf(subAuth, sharedSecret, authInfo, 32);

    const salt = this.randomSource.bytes(SALT_BYTES);

    // Content-encryption key (16 bytes) and nonce (12 bytes), per RFC 8188.
    const cek = await this.hkdf(
      salt,
      prkKey,
      this.joined(
        new TextEncoder().encode('Content-Encoding: aes128gcm'),
        new Uint8Array([0x00]),
      ),
      16,
    );
    const nonce = await this.hkdf(
      salt,
      prkKey,
      this.joined(
        new TextEncoder().encode('Content-Encoding: nonce'),
        new Uint8Array([0x00]),
      ),
      12,
    );

    // The 0x02 byte is the single-record padding delimiter; with one record
    // and no extra padding this is the only padding byte needed.
    const padded = this.joined(request.plaintext, new Uint8Array([0x02]));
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

    // RFC 8188 header: salt(16) || rs(4 big-endian) || idlen(1) || keyid(idlen).
    const rs = new Uint8Array(4);
    new DataView(rs.buffer).setUint32(0, RECORD_SIZE, false);
    const header = this.joined(
      salt,
      rs,
      new Uint8Array([serverPub.length]),
      serverPub,
    );

    return {
      body: this.joined(header, ciphertext),
      serverPublicKey: serverPub,
      salt,
    };
  }

  /**
   * A base64url key or secret as bytes, or the reason it is not one.
   *
   * @param value - base64url text
   * @param name - what it is, for the error
   * @returns the decoded bytes
   */
  private decode(value: string, name: string): Uint8Array {
    try {
      return base64.decodeUrl(value);
    } catch {
      throw new InvalidSubscriptionError(
        `The subscription ${name} is not base64url`,
      );
    }
  }

  /**
   * Concatenate any number of byte arrays in order.
   *
   * @param parts - the parts, in order
   * @returns one array holding all of them
   */
  private joined(...parts: readonly Uint8Array[]): Uint8Array {
    return Uint8Array.from(parts.flatMap((part) => [...part]));
  }

  /**
   * Translate a P-256 JWK public key into the 65-byte uncompressed point form.
   *
   * @param jwk - a P-256 public key
   * @returns the 65-byte uncompressed point
   */
  private toUncompressedPoint(jwk: JsonWebKey): Uint8Array {
    if (jwk.x === undefined || jwk.y === undefined) {
      throw new Error('JWK is missing x/y coordinates');
    }
    return this.joined(
      new Uint8Array([0x04]),
      base64.decodeUrl(jwk.x),
      base64.decodeUrl(jwk.y),
    );
  }

  /**
   * HKDF (RFC 5869): an HMAC-SHA-256 Extract and a single Expand step. Web
   * Crypto's native `HKDF` requires a CryptoKey and doesn't expose the
   * intermediate PRK we need to thread between RFC 8291's two HKDF chains, so
   * it is built directly on top of `crypto.subtle.sign`.
   *
   * @param salt - the HKDF salt
   * @param ikm - the input keying material
   * @param info - the context bytes
   * @param length - how many bytes to derive
   * @returns `length` bytes of output keying material
   */
  private async hkdf(
    salt: Uint8Array,
    ikm: Uint8Array,
    info: Uint8Array,
    length: number,
  ): Promise<Uint8Array> {
    const prk = await this.hmac(salt, ikm);
    // The required output never exceeds 32 bytes here, so a single block (T(1)) is enough.
    const block = await this.hmac(
      prk,
      this.joined(info, new Uint8Array([0x01])),
    );
    return block.slice(0, length);
  }

  /**
   * HMAC-SHA-256 of `data` under `key`.
   *
   * @param key - the HMAC key
   * @param data - what to sign
   * @returns the HMAC-SHA-256 of the data
   */
  private async hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      buffers.source(key),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    return new Uint8Array(
      await crypto.subtle.sign('HMAC', cryptoKey, buffers.source(data)),
    );
  }
}

/** The size of one record: the whole message is a single record of at most this. */
const RECORD_SIZE = 4096;

/** Length of the random salt, in bytes. */
const SALT_BYTES = 16;
