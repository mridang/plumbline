import { describe, expect, it } from '@jest/globals';

import { bodies, decodeChunks, readChunks } from '@/utils/body';

/** A body that arrives in pieces, and whether it was cancelled. */
interface Piped {
  /** The body's stream. */
  readonly body: ReadableStream<Uint8Array>;
  /** Whether the reader dropped it. */
  readonly cancelled: () => boolean;
}

/** A stream whose body arrives in the given pieces, noting whether it was cancelled. */
function inPieces(...pieces: string[]): Piped {
  const encoder = new TextEncoder();
  const state = { at: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = pieces[state.at];
      state.at += 1;
      if (next === undefined) {
        controller.close();
      } else {
        controller.enqueue(encoder.encode(next));
      }
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { body, cancelled: () => state.cancelled };
}

/** The text of what was read. */
async function textOf(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  maxChunks?: number,
) {
  const { chunks, truncated } = await readChunks(body, maxBytes, maxChunks);
  return { text: decodeChunks(chunks), truncated };
}

describe('readChunks', () => {
  it('reads a body that fits, whole', async () => {
    expect(await textOf(inPieces('hello ', 'world').body, 100)).toEqual({
      text: 'hello world',
      truncated: false,
    });
  });

  it('reads a body of exactly the limit without cutting it', async () => {
    expect(await textOf(inPieces('12345').body, 5)).toEqual({
      text: '12345',
      truncated: false,
    });
  });

  it('keeps the first bytes of a body that is too long, and says so', async () => {
    expect(await textOf(inPieces('abc', 'defgh', 'ijk').body, 6)).toEqual({
      text: 'abcdef',
      truncated: true,
    });
  });

  it('drops the connection instead of reading on', async () => {
    const stream = inPieces('abcdef', 'ghi', 'jkl');
    await textOf(stream.body, 3);
    expect(stream.cancelled()).toBe(true);
  });

  it('cuts a body that comes in more pieces than allowed', async () => {
    expect(
      await textOf(inPieces('a', 'b', 'c', 'd').body, 100, 2),
    ).toMatchObject({
      truncated: true,
    });
  });

  it('reads an empty body, and no body at all', async () => {
    expect(await textOf(inPieces().body, 10)).toEqual({
      text: '',
      truncated: false,
    });
    expect(await textOf(null, 10)).toEqual({ text: '', truncated: false });
  });
});

describe('decodeChunks', () => {
  it('decodes a character split between two pieces', () => {
    const bytes = new TextEncoder().encode('é');
    expect(decodeChunks([bytes.subarray(0, 1), bytes.subarray(1)])).toBe('é');
  });

  it('refuses invalid UTF-8 when asked to', () => {
    expect(() =>
      decodeChunks([new Uint8Array([0xff])], { fatal: true }),
    ).toThrow();
    expect(decodeChunks([new Uint8Array([0xff])])).toBe('\uFFFD');
  });
});

/** A POST with a body that arrives in the given pieces (no Content-Length, as with chunked uploads). */
function chunked(
  pieces: readonly (string | Uint8Array)[],
  headers: Record<string, string> = {},
): Request {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) {
        controller.enqueue(
          typeof piece === 'string' ? encoder.encode(piece) : piece,
        );
      }
      controller.close();
    },
  });
  return new Request('https://app.test/x', {
    method: 'POST',
    headers,
    body: stream,
    duplex: 'half',
  } as RequestInit);
}

describe('readBodyText', () => {
  it('reads a body under the limit', async () => {
    expect(await bodies.text(chunked(['héllo ', 'wörld']), 100)).toEqual({
      kind: 'ok',
      text: 'héllo wörld',
    });
  });

  it('reads a character that is split between two pieces', async () => {
    const bytes = new TextEncoder().encode('é');
    expect(
      await bodies.text(chunked([bytes.slice(0, 1), bytes.slice(1)]), 100),
    ).toEqual({ kind: 'ok', text: 'é' });
  });

  it('reads a request with no body as empty text', async () => {
    expect(
      await bodies.text(
        new Request('https://app.test/x', { method: 'POST' }),
        10,
      ),
    ).toEqual({ kind: 'ok', text: '' });
  });

  it('refuses a body that announces itself as too large without reading it', async () => {
    let pulled = false;
    // A zero buffer means nothing is pulled unless someone reads.
    const stream = new ReadableStream<Uint8Array>(
      {
        pull() {
          pulled = true;
        },
      },
      { highWaterMark: 0 },
    );
    const request = new Request('https://app.test/x', {
      method: 'POST',
      headers: { 'content-length': '5000' },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    expect(await bodies.text(request, 100)).toEqual({ kind: 'too-large' });
    expect(pulled).toBe(false);
  });

  it('cuts off a chunked body as soon as it passes the limit and cancels the upload', async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(40));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request('https://app.test/x', {
      method: 'POST',
      body: stream,
      duplex: 'half',
    } as RequestInit);
    expect(await bodies.text(request, 100)).toEqual({ kind: 'too-large' });
    expect(cancelled).toBe(true);
  });

  it('accepts a body of exactly the limit and refuses one byte more', async () => {
    const atLimit = await bodies.text(chunked(['a'.repeat(10)]), 10);
    expect(atLimit.kind).toBe('ok');
    const overLimit = await bodies.text(chunked(['a'.repeat(11)]), 10);
    expect(overLimit.kind).toBe('too-large');
  });

  it('turns away a caller who dribbles a body in more pieces than anyone needs', async () => {
    const pieces = Array.from({ length: 5000 }, () => 'a');
    expect(await bodies.text(chunked(pieces), 1_000_000)).toEqual({
      kind: 'too-large',
    });
  });

  it('calls invalid UTF-8 unreadable', async () => {
    expect(
      await bodies.text(chunked([new Uint8Array([255, 254])]), 100),
    ).toEqual({ kind: 'unreadable' });
  });
});

describe('readJsonBody', () => {
  it('parses JSON', async () => {
    expect(await bodies.json(chunked(['{"a":', '1}']), 100)).toEqual({
      kind: 'ok',
      value: { a: 1 },
    });
  });

  it('calls text that is not JSON, or not UTF-8, unparseable', async () => {
    expect(await bodies.json(chunked(['{nope']), 100)).toEqual({
      kind: 'unparseable',
    });
    expect(await bodies.json(chunked([new Uint8Array([255])]), 100)).toEqual({
      kind: 'unparseable',
    });
  });

  it('passes a too-large body through', async () => {
    expect(await bodies.json(chunked([`"${'a'.repeat(50)}"`]), 10)).toEqual({
      kind: 'too-large',
    });
  });
});

describe('readFormBody', () => {
  it('parses a URL-encoded form', async () => {
    const result = await bodies.form(
      chunked(['grant_type=refresh_token&token=a%20b']),
      100,
    );
    expect(result.kind).toBe('ok');
    if (result.kind === 'ok') {
      expect(result.form.get('grant_type')).toBe('refresh_token');
      expect(result.form.get('token')).toBe('a b');
    }
  });

  it('refuses a form over the limit', async () => {
    expect(await bodies.form(chunked([`a=${'b'.repeat(50)}`]), 10)).toEqual({
      kind: 'too-large',
    });
  });
});
