import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { readRequest } from '@/lib/api/input';
import type { Erased } from '@/lib/api/definition';

const Widget = z.object({ id: z.string(), size: z.coerce.number() });

/**
 * An operation that reads only what the test needs.
 *
 * @param extra - what else the operation declares
 * @returns the operation
 */
function operation(extra: Partial<Erased<unknown>> = {}): Erased<unknown> {
  return { handle: () => undefined, ...extra };
}

describe('readRequest', () => {
  it('reads a GET from the query string', async () => {
    const read = await readRequest(
      'GET',
      operation({ input: Widget }),
      new Request('https://app.example/x?id=a&size=2'),
    );
    expect(read.input).toEqual({ id: 'a', size: 2 });
  });

  it('reads a POST from the JSON body and not the query', async () => {
    const read = await readRequest(
      'POST',
      operation({ input: Widget }),
      new Request('https://app.example/x?id=query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"id":"body","size":1}',
      }),
    );
    expect(read.input).toEqual({ id: 'body', size: 1 });
  });

  it('reads nothing when the operation declares no input', async () => {
    const read = await readRequest(
      'POST',
      operation(),
      new Request('https://app.example/x', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'not json',
      }),
    );
    expect(read.input).toBeNull();
  });

  it('leaves limit and cursor out of a list query, and reads them as the page', async () => {
    const read = await readRequest(
      'GET',
      operation({ list: true, input: z.object({ id: z.string() }).strict() }),
      new Request('https://app.example/x?id=a&limit=5'),
    );
    expect(read.input).toEqual({ id: 'a' });
    expect(read.page.limit).toBe(5);
  });

  it('keeps limit and cursor in a query that is not a list', async () => {
    const schema = z.object({ limit: z.string() }).strict();
    const read = await readRequest(
      'GET',
      operation({ input: schema }),
      new Request('https://app.example/x?limit=5'),
    );
    expect(read.input).toEqual({ limit: '5' });
  });
});
