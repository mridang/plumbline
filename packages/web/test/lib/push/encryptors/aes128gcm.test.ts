import { describe, expect, it } from '@jest/globals';

import { Aes128GcmEncryptor } from '@/lib/push/encryptors/aes128gcm';
import { Hkdf } from '@/lib/push/encryptors/hkdf';
import { InvalidSubscriptionError } from '@/lib/push/errors';
import {
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
} from '@/lib/push/sources/webcrypto';
import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import { FixedKeyPairSource, FixedRandomSource } from '../fixed-sources';

/** RFC 8291, Appendix A: the inputs and the message the RFC publishes for them. */
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  /** The body RFC 8291 §5 publishes for these inputs. */
  encrypted:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** HMAC-SHA-256, for the receiver's side of the key derivation. */
async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const imported = await crypto.subtle.importKey(
    'raw',
    buffers.source(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', imported, buffers.source(data)),
  );
}

/** The bytes of several parts, one after the other. */
const join = (...parts: readonly Uint8Array[]): Uint8Array =>
  Uint8Array.from(parts.flatMap((part) => [...part]));

/** Text as bytes. */
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * What a browser does with a message: derive the keys from its own private key
 * and auth secret (RFC 8291 §3.4) and open the one record. The last octet of the
 * opened record is the padding delimiter, 0x02 for the one and only record.
 *
 * @param body - the message as posted
 * @param receiver - the browser's key pair
 * @param receiverPublic - the browser's public key
 * @param auth - the browser's auth secret
 * @returns the plaintext
 */
async function decrypt(
  body: Uint8Array,
  receiver: CryptoKeyPair,
  receiverPublic: Uint8Array,
  auth: Uint8Array,
): Promise<string> {
  const salt = body.slice(0, 16);
  const idLength = body[20] ?? 0;
  const serverPublic = body.slice(21, 21 + idLength);
  const ciphertext = body.slice(21 + idLength);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'ECDH',
        public: await crypto.subtle.importKey(
          'raw',
          buffers.source(serverPublic),
          { name: 'ECDH', namedCurve: 'P-256' },
          false,
          [],
        ),
      },
      receiver.privateKey,
      256,
    ),
  );
  const prkKey = await hmac(auth, shared);
  const ikm = first(
    32,
    await hmac(
      prkKey,
      join(
        bytes('WebPush: info\0'),
        receiverPublic,
        serverPublic,
        Uint8Array.of(1),
      ),
    ),
  );
  const prk = await hmac(salt, ikm);
  const cek = first(
    16,
    await hmac(
      prk,
      join(bytes('Content-Encoding: aes128gcm\0'), Uint8Array.of(1)),
    ),
  );
  const nonce = first(
    12,
    await hmac(prk, join(bytes('Content-Encoding: nonce\0'), Uint8Array.of(1))),
  );
  const opened = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: buffers.source(nonce) },
      await crypto.subtle.importKey(
        'raw',
        buffers.source(cek),
        { name: 'AES-GCM' },
        false,
        ['decrypt'],
      ),
      buffers.source(ciphertext),
    ),
  );
  expect(opened.at(-1)).toBe(2);
  return new TextDecoder().decode(opened.slice(0, -1));
}

/**
 * The first `count` bytes of `bytes`.
 *
 * @param count - how many bytes to keep
 * @param bytes - the bytes
 * @returns the leading bytes
 */
function first(count: number, source: Uint8Array): Uint8Array {
  return source.slice(0, count);
}

/**
 * An encryptor made of the real random source, key pairs and HKDF.
 *
 * @returns the encryptor
 */
function realEncryptor(): Aes128GcmEncryptor {
  return new Aes128GcmEncryptor(
    new WebCryptoRandomSource(),
    new WebCryptoKeyPairSource(),
    new Hkdf(),
  );
}

describe('Aes128GcmEncryptor against RFC 8291', () => {
  it('produces the exact message the RFC publishes for its inputs', async () => {
    const encryptor = new Aes128GcmEncryptor(
      new FixedRandomSource(base64.decodeUrl(RFC.salt)),
      new FixedKeyPairSource(RFC.asPublic, RFC.asPrivate),
      new Hkdf(),
    );
    const encrypted = await encryptor.encrypt({
      plaintext: bytes(RFC.plaintext),
      subscriberPublicKey: RFC.uaPublic,
      subscriberAuth: RFC.auth,
    });
    expect(base64.encodeUrl(encrypted.body)).toBe(RFC.encrypted);
    expect(base64.encodeUrl(encrypted.salt)).toBe(RFC.salt);
    expect(base64.encodeUrl(encrypted.serverPublicKey)).toBe(RFC.asPublic);
  });
});

describe('Aes128GcmEncryptor with its own keys', () => {
  /** A browser's subscription: a key pair and an auth secret. */
  async function browser() {
    const pair = await new WebCryptoKeyPairSource().generate();
    const publicKey = new Uint8Array(
      await crypto.subtle.exportKey('raw', pair.publicKey),
    );
    const auth = crypto.getRandomValues(new Uint8Array(16));
    return { pair, publicKey, auth };
  }

  it('makes a message the browser can open', async () => {
    const { pair, publicKey, auth } = await browser();
    const encrypted = await realEncryptor().encrypt({
      plaintext: bytes('{"title":"Hi ✓"}'),
      subscriberPublicKey: base64.encodeUrl(publicKey),
      subscriberAuth: base64.encodeUrl(auth),
    });
    expect(await decrypt(encrypted.body, pair, publicKey, auth)).toBe(
      '{"title":"Hi ✓"}',
    );
  });

  it('lays out the header: salt, a 4096 record size, the key length and the key', async () => {
    const { publicKey, auth } = await browser();
    const { body, serverPublicKey, salt } = await realEncryptor().encrypt({
      plaintext: bytes('x'),
      subscriberPublicKey: base64.encodeUrl(publicKey),
      subscriberAuth: base64.encodeUrl(auth),
    });
    expect(salt).toHaveLength(16);
    expect(serverPublicKey).toHaveLength(65);
    expect(serverPublicKey[0]).toBe(4);
    expect(Array.from(body.slice(0, 16))).toEqual([...salt]);
    expect(
      new DataView(body.buffer, body.byteOffset).getUint32(16, false),
    ).toBe(4096);
    expect(body[20]).toBe(65);
    expect(Array.from(body.slice(21, 86))).toEqual([...serverPublicKey]);
  });

  it('uses a fresh salt and key for every message', async () => {
    const { publicKey, auth } = await browser();
    const request = {
      plaintext: bytes('x'),
      subscriberPublicKey: base64.encodeUrl(publicKey),
      subscriberAuth: base64.encodeUrl(auth),
    };
    const encryptor = realEncryptor();
    const firstRun = await encryptor.encrypt(request);
    const second = await encryptor.encrypt(request);
    expect(base64.encodeUrl(firstRun.salt)).not.toBe(
      base64.encodeUrl(second.salt),
    );
    expect(base64.encodeUrl(firstRun.serverPublicKey)).not.toBe(
      base64.encodeUrl(second.serverPublicKey),
    );
  });

  it('refuses a subscription whose key or auth secret is not base64url', async () => {
    const { publicKey, auth } = await browser();
    const encryptor = realEncryptor();
    await expect(
      encryptor.encrypt({
        plaintext: bytes('x'),
        subscriberPublicKey: '***',
        subscriberAuth: base64.encodeUrl(auth),
      }),
    ).rejects.toThrow(InvalidSubscriptionError);
    await expect(
      encryptor.encrypt({
        plaintext: bytes('x'),
        subscriberPublicKey: base64.encodeUrl(publicKey),
        subscriberAuth: '***',
      }),
    ).rejects.toThrow(InvalidSubscriptionError);
  });

  it('refuses a public key that is not a P-256 point', async () => {
    await expect(
      realEncryptor().encrypt({
        plaintext: bytes('x'),
        subscriberPublicKey: base64.encodeUrl(Uint8Array.of(1, 2, 3)),
        subscriberAuth: base64.encodeUrl(new Uint8Array(16)),
      }),
    ).rejects.toThrow('not a P-256 point');
  });
});
