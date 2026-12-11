/**
 * @packageDocumentation
 *
 * Handling raw bytes for Web Crypto, which is stricter about its buffers than
 * the typed arrays the rest of the code passes around.
 */

/**
 * Prepares bytes for the platform.
 *
 * @public
 */
export interface ByteHandling {
  /**
   * A view Web Crypto accepts as a `BufferSource`. Web Crypto requires an
   * `ArrayBuffer`-backed view, and a typed array of unknown backing (which may
   * be shared memory) is not one to the compiler.
   * @param bytes - the bytes to hand over
   * @returns the same bytes over a plain `ArrayBuffer`
   */
  source(bytes: Uint8Array): BufferSource;
  /**
   * Join byte arrays end to end.
   * @param parts - the arrays, in order
   * @returns one array holding all of them
   */
  concat(...parts: readonly Uint8Array[]): Uint8Array;
}

/**
 * The standard {@link ByteHandling}.
 *
 * @public
 */
export class PlatformBuffers implements ByteHandling {
  /**
   * A view Web Crypto accepts as a `BufferSource`, over a plain `ArrayBuffer`.
   *
   * @param bytes - the bytes
   * @returns the same bytes over a plain `ArrayBuffer`
   */
  public source(bytes: Uint8Array): BufferSource {
    return new Uint8Array(bytes);
  }

  /**
   * Join byte arrays end to end into one.
   *
   * @param parts - the parts, in order
   * @returns one array holding all of them
   */
  public concat(...parts: readonly Uint8Array[]): Uint8Array {
    const joined = new Uint8Array(
      parts.reduce((sum, part) => sum + part.length, 0),
    );
    parts.reduce((offset, part) => {
      joined.set(part, offset);
      return offset + part.length;
    }, 0);
    return joined;
  }
}

/**
 * The byte handling the app uses.
 *
 * @public
 */
export const buffers: ByteHandling = new PlatformBuffers();
