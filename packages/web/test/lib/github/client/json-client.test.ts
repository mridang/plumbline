import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { JsonClient } from '@/lib/github/client/json-client';

const Schema = z.object({ n: z.number() });

/** A client whose fetch answers with `answer` and notes the address it was asked. */
function clientOf(answer: () => Response, seen: string[] = []) {
  return new JsonClient('https://api.test', async (input: unknown) => {
    seen.push(String(input));
    return answer();
  });
}

describe('JsonClient.request', () => {
  it('decodes a good answer and keeps its status and raw body', async () => {
    const result = await clientOf(() => Response.json({ n: 1 })).request(
      { path: '/x' },
      Schema,
    );
    expect(result).toEqual({
      ok: true,
      value: { n: 1 },
      raw: '{"n":1}',
      status: 200,
    });
  });

  it('adds the query to the address', async () => {
    const seen: string[] = [];
    await clientOf(() => Response.json({ n: 1 }), seen).request(
      { path: '/x', query: { a: '1' } },
      Schema,
    );
    expect(seen).toEqual(['https://api.test/x?a=1']);
  });

  it('answers a failure with the status for an HTTP error', async () => {
    const result = await clientOf(
      () => new Response('no', { status: 503 }),
    ).request({ path: '/x' }, Schema);
    expect(result).toMatchObject({ ok: false, status: 503, raw: 'no' });
  });

  it('answers a failure for a body that is not JSON', async () => {
    const result = await clientOf(() => new Response('<html>')).request(
      { path: '/x' },
      Schema,
    );
    expect(result).toMatchObject({ ok: false, status: 200, raw: '<html>' });
  });

  it('answers a failure for a body that does not fit the schema', async () => {
    const result = await clientOf(() => Response.json({ n: 'x' })).request(
      { path: '/x' },
      Schema,
    );
    expect(result).toMatchObject({ ok: false, status: 200 });
  });

  it('answers a failure, never a throw, when the fetch itself fails', async () => {
    const result = await new JsonClient('https://api.test', async () => {
      throw new Error('down');
    }).request({ path: '/x' }, Schema);
    expect(result).toEqual({ ok: false, error: 'down', raw: '' });
  });
});
