import { decodeChunks, readChunks } from './chunks';
import type { FormBody, JsonBody, TextBody } from './result';

/**
 * The most separate pieces a body may arrive in. Reading keeps a list of the
 * pieces so far, which is cheap for the few hundred a real client sends and
 * wasteful for a caller dribbling a byte at a time, who is turned away instead.
 */
const MAX_BODY_CHUNKS = 4096;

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
    if (announcedTooLarge(request, maxBytes)) {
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
}

/**
 * The body reader the API uses.
 *
 * @public
 */
export const bodies = new BodyReader();

/**
 * Whether the request announces a body over the limit before sending any of it.
 *
 * @param request - the incoming request
 * @param maxBytes - the most bytes to read
 * @returns `true` when the request announces a body over the limit before sending any of it
 */
function announcedTooLarge(request: Request, maxBytes: number): boolean {
  const length = Number(request.headers.get('content-length'));
  return Number.isFinite(length) && length > maxBytes;
}
