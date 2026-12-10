/**
 * @packageDocumentation
 *
 * Base64 for raw bytes, in the standard alphabet and the URL-safe one. The
 * platform's own encoder is used where it exists (`Uint8Array.prototype.toBase64`
 * and `Uint8Array.fromBase64`, which also reject malformed text); where the
 * runtime does not have it yet, `Buffer` does the same job. Either way there is
 * no hand-written alphabet translation or padding arithmetic.
 */

/** The `=` padding at the end of base64 text. */
const TRAILING_PADDING = /={1,2}$/u;
/** Text that is base64 in either alphabet, with optional padding. */
const BASE64_TEXT = /^[\w+/-]*={0,2}$/u;

/**
 * What the standard-alphabet and URL-safe encodings are asked for.
 *
 * @public
 */
export interface Base64Codec {
  /**
   * Encode bytes as standard base64, padded.
   * @param bytes - the bytes to encode
   * @returns the base64 text
   */
  encode(bytes: Uint8Array): string;
  /**
   * Decode standard base64 into bytes.
   * @param text - base64 text, padded or not
   * @returns the decoded bytes
   * @throws when the text is not base64
   */
  decode(text: string): Uint8Array;
  /**
   * Encode bytes as URL-safe base64 (`-` and `_`) with no padding.
   * @param bytes - the bytes to encode
   * @returns the URL-safe text
   */
  encodeUrl(bytes: Uint8Array): string;
  /**
   * Decode URL-safe base64, with or without padding, into bytes.
   *
   * @param text - URL-safe base64 text, with or without padding
   * @returns the decoded bytes
   * @throws when the text is not base64
   */
  decodeUrl(text: string): Uint8Array;
}

/**
 * Encodes and decodes base64 with the platform's own routines.
 *
 * @public
 */
export class PlatformBase64 implements Base64Codec {
  /**
   * Encode bytes as standard base64, padded.
   *
   * @param bytes - the bytes
   * @returns the base64 text
   */
  public encode(bytes: Uint8Array): string {
    return typeof bytes.toBase64 === 'function'
      ? bytes.toBase64()
      : Buffer.from(bytes).toString('base64');
  }

  /**
   * Decode standard base64 into bytes.
   *
   * @param text - the text
   * @returns the decoded bytes
   */
  public decode(text: string): Uint8Array {
    return this.read(text, 'base64');
  }

  /**
   * Encode bytes as URL-safe base64 with no padding.
   *
   * @param bytes - the bytes
   * @returns the URL-safe text
   */
  public encodeUrl(bytes: Uint8Array): string {
    return typeof bytes.toBase64 === 'function'
      ? bytes.toBase64({ alphabet: 'base64url', omitPadding: true })
      : Buffer.from(bytes).toString('base64url');
  }

  /**
   * Decode URL-safe base64, with or without padding, into bytes.
   *
   * @param text - the text
   * @returns the decoded bytes
   */
  public decodeUrl(text: string): Uint8Array {
    return this.read(text, 'base64url');
  }

  /**
   * Turn text into bytes, refusing what is not base64 (a `Buffer` would skip
   * stray characters instead of failing).
   * @param text - the text to decode
   * @param alphabet - which alphabet the caller expects
   * @returns the decoded bytes
   * @throws when the text is not base64 of that alphabet
   */
  private read(text: string, alphabet: 'base64' | 'base64url'): Uint8Array {
    if (typeof Uint8Array.fromBase64 === 'function') {
      return Uint8Array.fromBase64(text, {
        alphabet,
        lastChunkHandling: 'loose',
      });
    }
    const stripped = text.replace(TRAILING_PADDING, '');
    if (!BASE64_TEXT.test(text) || stripped.length % 4 === 1) {
      throw new SyntaxError('The text is not valid base64');
    }
    return new Uint8Array(Buffer.from(stripped, 'base64url'));
  }
}

/**
 * The base64 codec the app uses.
 *
 * @public
 */
export const base64: Base64Codec = new PlatformBase64();
