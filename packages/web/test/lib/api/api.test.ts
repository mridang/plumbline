import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { Api } from '@/lib/api/api';
import { ApiError } from '@/lib/api/error';

const Widget = z.object({ id: z.string(), size: z.number() });

/** An entity tag as the API sends it. */
const TAG = /^"[0-9a-f]{16}"$/u;

/** The caller the test API authenticates every request as. */
interface Caller {
  readonly uid: number;
  readonly id: string;
}

/**
 * An API whose auth reads the path's `id` segment into the caller.
 *
 * @returns the API with no operations yet
 */
function apiOf(): Api<Caller> {
  return new Api<Caller>({
    auth: {
      authenticate: (_request, params) => ({ uid: 1, id: params['id'] ?? '' }),
    },
    origin: () => 'https://app.example',
  });
}

/**
 * Call a route handler with a path's segments.
 *
 * @param handler - the route handler
 * @param url - the request's address
 * @param init - the request's method, headers and body
 * @param params - the dynamic segments
 * @returns the response
 */
async function call(
  handler: (
    request: Request,
    route?: { params?: Promise<Record<string, string>> },
  ) => Promise<Response>,
  url: string,
  init: RequestInit = {},
  params: Record<string, string> = {},
): Promise<Response> {
  return handler(new Request(url, init), { params: Promise.resolve(params) });
}

describe('Api', () => {
  it('answers each registered method and nothing else is exported', () => {
    const api = apiOf()
      .on('GET', { handle: () => ({ ok: true }) })
      .on('DELETE', { handle: () => undefined });
    const handlers = api.handlers();
    expect(Object.keys(handlers)).toHaveLength(2);
    expect(handlers).toHaveProperty('GET');
    expect(handlers).toHaveProperty('DELETE');
  });

  it('gives the caller what authenticate returned, with the path segments', async () => {
    const api = apiOf().on('GET', {
      handle: ({ caller }) => ({ uid: caller.uid, id: caller.id }),
    });
    const res = await call(
      api.handlers().GET,
      'https://app.example/x',
      {},
      { id: 'a' },
    );
    expect(await res.json()).toEqual({ uid: 1, id: 'a' });
  });

  it('reads a GET from the query and checks it with the input schema', async () => {
    const api = apiOf().on('GET', {
      input: z.object({ id: z.string(), size: z.coerce.number() }),
      handle: ({ input }) => input,
    });
    const res = await call(
      api.handlers().GET,
      'https://app.example/x?id=a&size=2',
    );
    expect(await res.json()).toEqual({ id: 'a', size: 2 });
  });

  it('refuses a GET whose query does not check, with its problems on one line', async () => {
    const api = apiOf().on('GET', {
      input: z.object({ id: z.string(), size: z.coerce.number() }),
      handle: () => ({}),
    });
    const res = await call(api.handlers().GET, 'https://app.example/x?id=a');
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      detail: expect.stringContaining('size: '),
    });
  });

  it('reads a POST from the JSON body and refuses a body that does not check with its list', async () => {
    const api = apiOf().on('POST', {
      input: Widget,
      body: { invalid: 'Widget is not valid.' },
      handle: ({ input }) => input,
    });
    const res = await call(api.handlers().POST, 'https://app.example/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"id":1}',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      detail: 'Widget is not valid.',
      errors: expect.any(Array),
    });
  });

  it('reads no body for an operation with no input, even on POST', async () => {
    const api = apiOf().on('POST', { handle: () => undefined });
    const res = await call(api.handlers().POST, 'https://app.example/x', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'not json',
    });
    expect(res.status).toBe(204);
  });

  it('answers 415 for a body in a media type the operation does not read', async () => {
    const api = apiOf().on('PATCH', { input: Widget, handle: () => ({}) });
    const res = await call(api.handlers().PATCH, 'https://app.example/x', {
      method: 'PATCH',
      headers: { 'content-type': 'text/plain' },
      body: '{}',
    });
    expect(res.status).toBe(415);
  });

  it('accepts a body in a media type it names besides JSON, and words its own refusal', async () => {
    const api = apiOf().on('PATCH', {
      input: (raw) =>
        typeof raw['size'] === 'number'
          ? { ok: true, value: { size: raw['size'] } }
          : { ok: false, errors: ['size: wrong'] },
      body: {
        mediaTypes: ['application/merge-patch+json'],
        invalid: 'The patch is not valid.',
      },
      handle: ({ input }) => input,
    });
    const ok = await call(api.handlers().PATCH, 'https://app.example/x', {
      method: 'PATCH',
      headers: { 'content-type': 'application/merge-patch+json' },
      body: '{"size":3}',
    });
    expect(await ok.json()).toEqual({ size: 3 });
    const bad = await call(api.handlers().PATCH, 'https://app.example/x', {
      method: 'PATCH',
      headers: { 'content-type': 'application/merge-patch+json' },
      body: '{"size":"x"}',
    });
    expect(await bad.json()).toMatchObject({
      detail: 'The patch is not valid.',
      errors: ['size: wrong'],
    });
  });

  it('refuses a body over its size with 413 and the limit in KiB', async () => {
    const api = apiOf().on('POST', {
      input: Widget,
      body: { maxBytes: 2048 },
      handle: () => undefined,
    });
    const res = await call(api.handlers().POST, 'https://app.example/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ a: 'x'.repeat(3000) }),
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({
      detail: 'The request body must be at most 2 KiB.',
    });
  });
});

describe('Api writes its answer', () => {
  it('answers 201 with a Location, and the view of what was made', async () => {
    const api = apiOf().on('POST', {
      input: Widget,
      handle: ({ input }) => input,
      created: true,
      location: (made) => `/api/widgets/${made.id}`,
      view: (made) => ({ name: made.id }),
    });
    const res = await call(api.handlers().POST, 'https://app.example/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"id":"w1","size":1}',
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('location')).toBe(
      'https://app.example/api/widgets/w1',
    );
    expect(await res.json()).toEqual({ name: 'w1' });
  });

  it('chooses 201 by what handle returned when created is a function', async () => {
    const api = apiOf().on('GET', {
      created: (made: { readonly fresh: boolean }) => made.fresh,
      handle: () => ({ fresh: true }),
    });
    const res = await call(api.handlers().GET, 'https://app.example/x');
    expect(res.status).toBe(201);
  });

  it('answers 404 with the name when handle returns nothing and missing is set', async () => {
    const api = apiOf().on('GET', {
      missing: 'widget',
      handle: () => undefined,
    });
    const res = await call(api.handlers().GET, 'https://app.example/x');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ detail: 'No such widget.' });
  });

  it('answers 204 when handle returns nothing and missing is not set', async () => {
    const api = apiOf().on('GET', { handle: () => undefined });
    const res = await call(api.handlers().GET, 'https://app.example/x');
    expect(res.status).toBe(204);
  });

  it('sends an ETag for the wire form and refuses a stale If-Match with 412', async () => {
    const api = apiOf()
      .on('GET', { etag: true, handle: () => ({ size: 1 }) })
      .on('PATCH', {
        etag: true,
        input: Widget,
        precondition: () => ({ size: 1 }),
        handle: () => ({ size: 2 }),
      });
    const get = await call(api.handlers().GET, 'https://app.example/x');
    const tag = get.headers.get('etag');
    expect(tag).toMatch(TAG);
    const current = await call(api.handlers().PATCH, 'https://app.example/x', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'if-match': tag ?? '' },
      body: '{"id":"a","size":2}',
    });
    expect(current.status).toBe(200);
    const stale = await call(api.handlers().PATCH, 'https://app.example/x', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'if-match': '"0000000000000000"',
      },
      body: '{"id":"a","size":2}',
    });
    expect(stale.status).toBe(412);
  });

  it('checks the precondition before the handler runs', async () => {
    const order: string[] = [];
    const api = apiOf().on('PUT', {
      input: Widget,
      precondition: () => {
        order.push('precondition');
        return { size: 1 };
      },
      handle: () => {
        order.push('handle');
      },
    });
    await call(api.handlers().PUT, 'https://app.example/x', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'if-match': '"0000000000000000"',
      },
      body: '{"id":"a","size":1}',
    });
    expect(order).toEqual(['precondition']);
  });

  it('sends the headers the operation declares', async () => {
    const api = apiOf().on('GET', {
      headers: { 'Cache-Control': 'private, no-cache' },
      handle: () => ({}),
    });
    const res = await call(api.handlers().GET, 'https://app.example/x');
    expect(res.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('gives the refusal of an ApiError thrown by handle as its problem document', async () => {
    const api = apiOf().on('GET', {
      handle: () => {
        throw ApiError.notFound('widget');
      },
    });
    const res = await call(api.handlers().GET, 'https://app.example/x');
    expect(res.status).toBe(404);
  });

  it('answers 500 for anything else thrown', async () => {
    const plain = apiOf().on('GET', {
      handle: () => {
        throw new Error('boom');
      },
    });
    const res = await call(plain.handlers().GET, 'https://app.example/x');
    expect(res.status).toBe(500);
  });

  it('refuses over a limit before it authenticates', async () => {
    const api = new Api<Caller>({
      auth: {
        authenticate: () => {
          throw new Error('should not run');
        },
      },
      limit: async () => new Response(null, { status: 429 }),
    }).on('GET', { handle: () => undefined });
    const res = await call(api.handlers().GET, 'https://app.example/x');
    expect(res.status).toBe(429);
  });
});
