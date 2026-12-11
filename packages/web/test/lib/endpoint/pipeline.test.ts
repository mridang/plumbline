import { describe, expect, it } from '@jest/globals';

import { ApiError } from '@/lib/endpoint/error';
import { Pipeline } from '@/lib/endpoint/pipeline';

const request = new Request('https://app.example/x');

describe('Pipeline.run', () => {
  it('runs authenticate, read, handle and write in that order, passing the caller on', async () => {
    const order: string[] = [];
    const pipeline = new Pipeline<string, number, string>({
      authenticate: () => {
        order.push('authenticate');
        return 'ada';
      },
      read: (_request, _route, caller) => {
        order.push(`read ${caller}`);
        return 7;
      },
      handle: ({ input, caller }) => {
        order.push(`handle ${caller} ${input}`);
        return `${caller}:${input}`;
      },
      write: (output) => {
        order.push('write');
        return new Response(output);
      },
    });
    const res = await pipeline.run(request);
    expect(await res.text()).toBe('ada:7');
    expect(order).toEqual([
      'authenticate',
      'read ada',
      'handle ada 7',
      'write',
    ]);
  });

  it('gives authenticate and read the route params the route resolves to', async () => {
    const seen: string[] = [];
    const pipeline = new Pipeline<string, string, string>({
      authenticate: (_request, params) => {
        seen.push(`authenticate ${params['id']}`);
        return 'ada';
      },
      read: (_request, params) => {
        seen.push(`read ${params['id']}`);
        return 'input';
      },
      handle: ({ input }) => input,
      write: (output) => new Response(output),
    });
    await pipeline.run(request, { params: Promise.resolve({ id: '42' }) });
    expect(seen).toEqual(['authenticate 42', 'read 42']);
  });

  it('answers an ApiError thrown at any step with its problem document', async () => {
    const pipeline = new Pipeline<string, string, string>({
      authenticate: () => {
        throw ApiError.unauthorized();
      },
      read: () => '',
      handle: () => '',
      write: () => new Response(''),
    });
    const res = await pipeline.run(request);
    expect(res.status).toBe(401);
  });

  it('sends a Response that is thrown as it is', async () => {
    const pipeline = new Pipeline<string, string, string>({
      authenticate: () => 'x',
      read: () => {
        throw new Response(null, { status: 418 });
      },
      handle: () => '',
      write: () => new Response(''),
    });
    const res = await pipeline.run(request);
    expect(res.status).toBe(418);
  });

  it('gives anything else to onError', async () => {
    const pipeline = new Pipeline<string, string, string>(
      {
        authenticate: () => 'x',
        read: () => '',
        handle: () => {
          throw new Error('boom');
        },
        write: () => new Response(''),
      },
      () => new Response(null, { status: 500 }),
    );
    const res = await pipeline.run(request);
    expect(res.status).toBe(500);
  });

  it('answers a thrown non-refusal with a problem document by default', async () => {
    const pipeline = new Pipeline<string, string, string>({
      authenticate: () => 'x',
      read: () => '',
      handle: () => {
        throw new Error('boom');
      },
      write: () => new Response(''),
    });
    const res = await pipeline.run(request);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
  });
});
