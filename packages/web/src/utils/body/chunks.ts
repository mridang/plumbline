/** What reading a body gave. */
export interface BodyChunks {
  /** At most `maxBytes` of the body, in the pieces it came in. */
  readonly chunks: readonly Uint8Array[];
  /** Whether the body was longer than `maxBytes` (or came in more than `maxChunks` pieces). */
  readonly truncated: boolean;
}

/**
 * Read a body piece by piece until it ends or passes the limit. When it passes,
 * the last piece is cut to fit, the connection is dropped, and `truncated` says so.
 *
 * @param body - the body's stream; a missing one reads as empty
 * @param maxBytes - the most bytes to read
 * @param maxChunks - the most pieces to read, so many tiny pieces cannot cost more than the bytes do
 * @returns the pieces read, and whether the body was cut off
 */
export async function readChunks(
  body: ReadableStream<Uint8Array> | null | undefined,
  maxBytes: number,
  maxChunks = Number.POSITIVE_INFINITY,
): Promise<BodyChunks> {
  const reader = body?.getReader();
  if (!reader) {
    return { chunks: [], truncated: false };
  }
  const collect = async (
    chunks: readonly Uint8Array[],
    size: number,
  ): Promise<BodyChunks> => {
    const { done, value } = await reader.read();
    if (done) {
      return { chunks, truncated: false };
    }
    if (size + value.byteLength > maxBytes || chunks.length >= maxChunks) {
      await reader.cancel().catch(() => undefined);
      return {
        chunks: [...chunks, value.subarray(0, Math.max(0, maxBytes - size))],
        truncated: true,
      };
    }
    return collect([...chunks, value], size + value.byteLength);
  };
  return collect([], 0);
}

/**
 * The pieces of a body as text. One decoder reads them in order, so a character
 * split between two pieces still decodes.
 *
 * @param chunks - the pieces, in order
 * @param options - how to decode
 * @param options.fatal - make invalid UTF-8 an error instead of a replacement character
 * @returns the text
 */
export function decodeChunks(
  chunks: readonly Uint8Array[],
  options: {
    /**
     *
     */
    readonly fatal?: boolean;
  } = {},
): string {
  const decoder = new TextDecoder('utf-8', { fatal: options.fatal ?? false });
  return (
    chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join('') +
    decoder.decode()
  );
}
