/**
 * @packageDocumentation
 *
 * Reading a body without trusting its size. A request or a response from
 * someone else can be any length, and a Worker has 128 MB of memory, so a body
 * is read in pieces and cut off, with the connection dropped, once it passes the
 * limit. Everything that reads a body with a limit uses this one reader.
 *
 * `BodyReader` below reads a whole request body as text, JSON or a form within
 * its limit; it refuses a body that announces itself as too large without
 * reading a byte, and drops a chunked or lying one the moment it passes the
 * limit.
 */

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

/**
 * The most separate pieces a body may arrive in. Reading keeps a list of the
 * pieces so far, which is cheap for the few hundred a real client sends and
 * wasteful for a caller dribbling a byte at a time, who is turned away instead.
 */
const MAX_BODY_CHUNKS = 4096;

/**
 * What reading a body as text came to.
 *
 * @public
 */
export type TextBody =
  | {
      /** Which way the read went. */
      readonly kind: 'ok';
      /** The body as text. */
      readonly text: string;
    }
  | {
      /** Which way the read went. */
      readonly kind: 'too-large';
    }
  | {
      /** Which way the read went. */
      readonly kind: 'unreadable';
    };

/**
 * What reading a body as JSON came to.
 *
 * @public
 */
export type JsonBody =
  | {
      /** Which way the read went. */
      readonly kind: 'ok';
      /** The parsed JSON. */
      readonly value: unknown;
    }
  | {
      /** Which way the read went. */
      readonly kind: 'too-large';
    }
  | {
      /** Which way the read went. */
      readonly kind: 'unparseable';
    };

/**
 * What reading a URL-encoded form body came to.
 *
 * @public
 */
export type FormBody =
  | {
      /** Which way the read went. */
      readonly kind: 'ok';
      /** The submitted form fields. */
      readonly form: URLSearchParams;
    }
  | {
      /** Which way the read went. */
      readonly kind: 'too-large';
    }
  | {
      /** Which way the read went. */
      readonly kind: 'unreadable';
    };

/**
 * Reads request bodies without trusting their size.
 *
 * @public
 */
export class BodyReader {
  /**
   * Read the request body as UTF-8 text, refusing anything over `maxBytes`.
   * Invalid UTF-8 is `unreadable`; a request with no body reads as empty text.
   *
   * @param request - the incoming request
   * @param maxBytes - the most bytes to read
   * @returns the body as text, or why it could not be read
   */
  public async text(request: Request, maxBytes: number): Promise<TextBody> {
    if (this.announcedTooLarge(request, maxBytes)) {
      return { kind: 'too-large' };
    }
    const { chunks, truncated } = await readChunks(
      request.body,
      maxBytes,
      MAX_BODY_CHUNKS,
    );
    if (truncated) {
      return { kind: 'too-large' };
    }
    try {
      // `fatal` makes invalid UTF-8 an error.
      return { kind: 'ok', text: decodeChunks(chunks, { fatal: true }) };
    } catch {
      return { kind: 'unreadable' };
    }
  }

  /**
   * Read the request body as JSON, refusing anything over `maxBytes`.
   *
   * @param request - the incoming request
   * @param maxBytes - the most bytes to read
   * @returns the parsed JSON, or why it could not be read
   */
  public async json(request: Request, maxBytes: number): Promise<JsonBody> {
    const body = await this.text(request, maxBytes);
    if (body.kind !== 'ok') {
      return body.kind === 'too-large' ? body : { kind: 'unparseable' };
    }
    try {
      return { kind: 'ok', value: JSON.parse(body.text) };
    } catch {
      return { kind: 'unparseable' };
    }
  }

  /**
   * Read a URL-encoded form body (`application/x-www-form-urlencoded`, which is
   * what a browser sends for a plain `<form>` and what OAuth clients send to
   * the token endpoint), refusing anything over `maxBytes`.
   *
   * @param request - the incoming request
   * @param maxBytes - the most bytes to read
   * @returns the form fields, or why they could not be read
   */
  public async form(request: Request, maxBytes: number): Promise<FormBody> {
    const body = await this.text(request, maxBytes);
    return body.kind === 'ok'
      ? { kind: 'ok', form: new URLSearchParams(body.text) }
      : body;
  }

  /**
   * Whether the request announces a body over the limit before sending any of it.
   *
   * @param request - the incoming request
   * @param maxBytes - the most bytes to read
   * @returns `true` when the request announces a body over the limit before sending any of it
   */
  private announcedTooLarge(request: Request, maxBytes: number): boolean {
    const length = Number(request.headers.get('content-length'));
    return Number.isFinite(length) && length > maxBytes;
  }
}

/**
 * The body reader the API uses.
 *
 * @public
 */
export const bodies = new BodyReader();
