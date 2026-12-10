import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { ApiController, ApiError } from '@/lib/api';

const URL_BASE = 'https://app.test';

/** A quoted entity tag. */
const QUOTED_TAG = /^"[0-9a-f]{16}"$/u;

/** A request to the controller. */
const get = (path = '/x', init?: RequestInit) =>
  new Request(`${URL_BASE}${path}`, init);

/** A request that carries a JSON body. */
const send = (method: string, body: unknown, type = 'application/json') =>
  new Request(`${URL_BASE}/x`, {
    method,
    headers: { 'content-type': type },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

/** The status of an answer still on its way. */
const statusOf = async (pending: Promise<Response>): Promise<number> => {
  const res = await pending;
  return res.status;
};

/** The JSON body of an answer still on its way. */
const jsonOf = async <T = Record<string, unknown>>(
  pending: Promise<Response>,
): Promise<T> => {
  const res = await pending;
  return res.json<T>();
};

/** A header of an answer still on its way. */
const headerOf = async (
  pending: Promise<Response>,
  name: string,
): Promise<string | null> => {
  const res = await pending;
  return res.headers.get(name);
};

describe('what handle returns', () => {
  it('is sent as JSON with 200', async () => {
    const { GET } = new ApiController()
      .on({ method: 'GET', handle: () => ({ hello: 'world' }) })
      .handlers();
    const res = await GET(get());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hello: 'world' });
  });

  it('is a 204 when it is nothing', async () => {
    const { DELETE } = new ApiController()
      .on({ method: 'DELETE', handle: () => undefined })
      .handlers();
    const res = await DELETE(get('/x', { method: 'DELETE' }));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('is a 404 naming what was missing when it is nothing and `missing` says so', async () => {
    const { GET } = new ApiController()
      .on({
        method: 'GET',
        missing: 'widget',
        handle: (): string | undefined => undefined,
      })
      .handlers();
    const res = await GET(get());
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ detail: 'No such widget.' });
  });

  it('is sent as it is when it is a response', async () => {
    const { GET } = new ApiController()
      .on({
        method: 'GET',
        handle: () => new Response('streamed', { status: 202 }),
      })
      .handlers();
    const res = await GET(get());
    expect(res.status).toBe(202);
    expect(await res.text()).toBe('streamed');
  });

  it('is turned into what is sent by `view`, with the endpoint headers', async () => {
    const { GET } = new ApiController()
      .on({
        method: 'GET',
        headers: { 'Cache-Control': 'private' },
        handle: () => ({ id: 1, secret: 's' }),
        view: (found) => ({ id: found.id }),
      })
      .handlers();
    const res = await GET(get());
    expect(res.headers.get('cache-control')).toBe('private');
    expect(await res.json()).toEqual({ id: 1 });
  });

  it('is a 201 with an absolute Location when `created` and `location` say so', async () => {
    const { POST } = new ApiController({ origin: () => 'https://public.test' })
      .on({
        method: 'POST',
        created: true,
        handle: () => ({ id: 'a1' }),
        location: (made) => `/x/${made.id}`,
      })
      .handlers();
    const res = await POST(get('/x', { method: 'POST' }));
    expect(res.status).toBe(201);
    expect(res.headers.get('location')).toBe('https://public.test/x/a1');
  });

  it('is a 201 only when `created` says so for this result', async () => {
    const { POST } = new ApiController()
      .on({
        method: 'POST',
        handle: () => ({ fresh: false }),
        created: (made) => made.fresh,
      })
      .handlers();
    const res = await POST(get('/x', { method: 'POST' }));
    expect(res.status).toBe(200);
  });
});

describe('the context', () => {
  it('is made from the request and the path parameters, and given to handle', async () => {
    const { GET } = new ApiController<{ id: string }>({
      context: (_request, params) => ({ id: params['id'] ?? '' }),
    })
      .on({ method: 'GET', handle: ({ ctx }) => ({ got: ctx.id }) })
      .handlers();
    const res = await GET(get(), { params: Promise.resolve({ id: '42' }) });
    expect(await res.json()).toEqual({ got: '42' });
  });

  it('can refuse, and the refusal is the answer', async () => {
    const { GET } = new ApiController({
      context: () => {
        throw ApiError.unauthorized();
      },
    })
      .on({ method: 'GET', handle: () => 'never' })
      .handlers();
    expect(await statusOf(GET(get()))).toBe(401);
  });
});

describe('the query', () => {
  const { GET } = new ApiController()
    .on({
      method: 'GET',
      query: z.object({ group: z.enum(['a', 'b']).optional() }),
      handle: ({ query }) => ({ group: query.group ?? null }),
    })
    .handlers();

  it('is checked and given to handle', async () => {
    expect(await jsonOf(GET(get('/x?group=a')))).toEqual({
      group: 'a',
    });
  });

  it('is refused with a 400 that says what is wrong', async () => {
    const res = await GET(get('/x?group=z'));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      detail: expect.stringContaining('group'),
    });
  });
});

describe('the body', () => {
  const { POST, PATCH } = new ApiController()
    .on({
      method: 'POST',
      body: {
        parse: z.object({ name: z.string() }),
        notObject: 'Send an object.',
        invalid: 'Not a widget.',
      },
      handle: ({ body }) => ({ name: body.name }),
    })
    .on({
      method: 'PATCH',
      body: {
        parse: (raw) =>
          typeof raw['n'] === 'number'
            ? { ok: true, value: raw['n'] }
            : { ok: false, errors: ['n: must be a number.'] },
        mediaTypes: ['application/merge-patch+json'],
        maxBytes: 16,
      },
      handle: ({ body }) => ({ n: body }),
    })
    .handlers();

  it('is read, checked and given to handle', async () => {
    expect(await jsonOf(POST(send('POST', { name: 'a' })))).toEqual({
      name: 'a',
    });
  });

  it('is refused with a 415 in a media type the endpoint does not read', async () => {
    expect(await statusOf(POST(send('POST', {}, 'text/plain')))).toBe(415);
  });

  it('is refused with a 400 when it is not JSON', async () => {
    expect(await statusOf(POST(send('POST', '{nope')))).toBe(400);
  });

  it('is refused with the endpoint’s own words when it is not an object', async () => {
    const res = await POST(send('POST', '[1]'));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ detail: 'Send an object.' });
  });

  it('is refused with the list of what is wrong when the check fails', async () => {
    const res = await POST(send('POST', { name: 1 }));
    expect(await res.json()).toMatchObject({
      detail: 'Not a widget.',
      errors: [expect.stringContaining('name')],
    });
  });

  it('can be checked by a function, in another media type', async () => {
    const ok = await PATCH(
      send('PATCH', { n: 4 }, 'application/merge-patch+json'),
    );
    expect(await ok.json()).toEqual({ n: 4 });
    const bad = await PATCH(send('PATCH', { n: 'x' }));
    expect(await bad.json()).toMatchObject({
      errors: ['n: must be a number.'],
    });
  });

  it('is refused with a 413 over the endpoint’s size limit', async () => {
    const res = await PATCH(send('PATCH', { n: 1, pad: 'x'.repeat(100) }));
    expect(res.status).toBe(413);
  });
});

describe('a list', () => {
  const rows = [1, 2, 3, 4, 5].map((n) => ({ id: String(n), at: `t${n}` }));
  const { GET } = new ApiController({ origin: () => 'https://public.test' })
    .on({
      method: 'GET',
      list: true,
      handle: ({ page }) =>
        page.slice(rows, (row) => ({ key: row.at, id: row.id })),
      view: (row) => ({ id: row.id }),
    })
    .handlers();

  it('is answered as a page with a link to the next', async () => {
    const res = await GET(get('/x?limit=2'));
    const page = await res.json<{
      self: string;
      next?: string;
      items: { id: string }[];
    }>();
    expect(page.items).toEqual([{ id: '1' }, { id: '2' }]);
    expect(page.self).toBe('https://public.test/x?limit=2');
    expect(page.next).toContain('cursor=');
  });

  it('carries on after the cursor and ends with no next link', async () => {
    const first = await jsonOf<{ next: string }>(GET(get('/x?limit=2')));
    const second = await jsonOf<{ items: { id: string }[]; next: string }>(
      GET(get(`/x${new globalThis.URL(first.next).search}`)),
    );
    expect(second.items).toEqual([{ id: '3' }, { id: '4' }]);
    const third = await jsonOf<{ items: { id: string }[]; next?: string }>(
      GET(get(`/x${new globalThis.URL(second.next).search}`)),
    );
    expect(third.items).toEqual([{ id: '5' }]);
    expect(third.next).toBeUndefined();
  });

  it('refuses a limit that is not a whole number from 1 to 100', async () => {
    expect(await statusOf(GET(get('/x?limit=0')))).toBe(400);
    expect(await statusOf(GET(get('/x?limit=101')))).toBe(400);
  });

  it('refuses a cursor it did not hand out', async () => {
    expect(await statusOf(GET(get('/x?cursor=garbage')))).toBe(400);
  });

  it('can be paged by the database itself', async () => {
    const paged = new ApiController()
      .on({
        method: 'GET',
        list: true,
        handle: ({ page }) => ({
          items: [{ id: 'a' }, { id: 'b' }].slice(0, page.limit),
          next: { key: 'k', id: 'b' },
        }),
      })
      .handlers();
    const body = await jsonOf<{ next: string }>(paged.GET(get('/x?limit=2')));
    expect(body.next).toContain('cursor=');
  });
});

describe('entity tags', () => {
  const store = { value: { n: 1 } };
  const { GET, PATCH } = new ApiController()
    .on({ method: 'GET', etag: true, handle: () => store.value })
    .on({
      method: 'PATCH',
      etag: true,
      body: { parse: z.object({ n: z.number() }) },
      precondition: () => store.value,
      handle: ({ body }) => {
        store.value = body;
        return store.value;
      },
    })
    .handlers();

  it('are sent with the answer', async () => {
    expect(await headerOf(GET(get()), 'etag')).toMatch(QUOTED_TAG);
  });

  it('let a write through when If-Match names the current tag', async () => {
    const tag = (await headerOf(GET(get()), 'etag')) ?? '';
    const req = send('PATCH', { n: 2 });
    req.headers.set('if-match', tag);
    expect(await statusOf(PATCH(req))).toBe(200);
  });

  it('refuse a write with a 412 when If-Match names an old tag', async () => {
    const req = send('PATCH', { n: 3 });
    req.headers.set('if-match', '"stale"');
    expect(await statusOf(PATCH(req))).toBe(412);
  });
});

describe('failures', () => {
  it('thrown as an ApiError are its problem document', async () => {
    const { GET } = new ApiController()
      .on({
        method: 'GET',
        handle: () => {
          throw ApiError.rateLimited('Slow down.', 9);
        },
      })
      .handlers();
    const res = await GET(get());
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('9');
  });

  it('thrown as anything else are a 500 that says nothing about the cause', async () => {
    const { GET } = new ApiController()
      .on({
        method: 'GET',
        handle: () => {
          throw new Error('database password is hunter2');
        },
      })
      .handlers();
    const res = await GET(get());
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('hunter2');
  });

  it('can be answered another way by `onError`', async () => {
    const { GET } = new ApiController({
      onError: () => new Response('custom', { status: 599 }),
    })
      .on({
        method: 'GET',
        handle: () => {
          throw new Error('x');
        },
      })
      .handlers();
    expect(await statusOf(GET(get()))).toBe(599);
  });
});

describe('methods', () => {
  it('are mounted only when registered, so Next answers 405 for the rest', () => {
    const handlers = new ApiController()
      .on({ method: 'GET', handle: () => 1 })
      .handlers();
    expect(Object.keys(handlers)).toEqual(['GET']);
  });
});
