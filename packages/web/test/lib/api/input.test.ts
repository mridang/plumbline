import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { inputOf } from '@/lib/api/input';

const WidgetQuery = z.object({ id: z.string(), size: z.coerce.number() });

describe('inputOf', () => {
  it('reads a GET from the query string', async () => {
    const input = await inputOf(
      new Request('https://app.example/x?id=a&size=2'),
      'GET',
      {},
      WidgetQuery,
    );
    expect(input).toEqual({ id: 'a', size: 2 });
  });

  it('reads a POST from the JSON body and not the query', async () => {
    const request = new Request('https://app.example/x?id=query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"id":"body","size":1}',
    });
    const input = await inputOf(request, 'POST', {}, WidgetQuery);
    expect(input).toEqual({ id: 'body', size: 1 });
  });

  it('lets the path parameter win over the query value of the same name', async () => {
    const request = new Request('https://app.example/x?id=query&size=1');
    const input = await inputOf(request, 'GET', { id: 'path' }, WidgetQuery);
    expect(input.id).toBe('path');
  });
});
