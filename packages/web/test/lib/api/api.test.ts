import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { Api } from '@/lib/api/api';
import { ApiController } from '@/lib/api/controller';
import { ApiError } from '@/lib/api/error';
import { problems } from '@/lib/api/problems';

const Widget = z.object({ id: z.string(), size: z.number() });
const auth = { authenticate: () => ({ uid: 1 }) };

/** A response, described by what a client sees of it. */
interface Described {
  readonly status: number;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: string;
}

/**
 * What a client sees of a response: its status, its headers and its body text.
 *
 * @param res - the response
 * @returns the description
 */
async function described(res: Response): Promise<Described> {
  return {
    status: res.status,
    headers: [...res.headers.entries()],
    body: await res.text(),
  };
}

/**
 * A POST with a JSON body.
 *
 * @param body - the body text
 * @returns the request
 */
function jsonPost(body: string): Request {
  return new Request('https://app.example/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
}

/**
 * Compile-time cases. Each `@ts-expect-error` is a use the types must refuse; the
 * function is never called, so it only has to compile.
 *
 * @returns nothing
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment -- the lines that the compiler refuses are never run */
function refusedAtCompileTime(): boolean {
  const base = new Api({ auth }).on('GET', {
    input: z.object({ id: z.string() }),
    output: Widget,
    handle: ({ input }) => ({ id: input.id, size: 1 }),
  });
  // @ts-expect-error a method cannot be registered twice
  base.on('GET', {
    input: z.object({}),
    output: Widget,
    handle: () => ({ id: '', size: 0 }),
  });
  // @ts-expect-error DELETE is an HTTP method; FETCH is not
  new Api({ auth }).on('FETCH', {
    input: z.object({}),
    output: Widget,
    handle: () => ({ id: '', size: 0 }),
  });
  new Api({ auth }).on('POST', {
    input: z.object({}),
    output: Widget,
    // @ts-expect-error the handler must return what the output schema accepts
    handle: () => ({ id: 'x' }),
  });
  const handlers = base.handlers();
  // @ts-expect-error a method that was never registered has no handler to export
  const put = handlers.PUT;
  new Api({ auth }).on('PUT', {
    input: z.object({ id: z.string() }),
    output: Widget,
    // @ts-expect-error the input is typed by the schema, so a field it lacks is unknown
    handle: ({ input }) => ({ id: input.nope, size: 0 }),
  });
  return put === undefined;
}
/* eslint-enable @typescript-eslint/no-unsafe-assignment -- end of the compile-time cases */

describe('Api.handlers', () => {
  it('answers a GET with the checked query and the output it returns', async () => {
    const { GET } = new Api({ auth })
      .on('GET', {
        input: z.object({ id: z.string() }),
        output: Widget,
        handle: ({ input }) => ({ id: input.id, size: 3 }),
      })
      .handlers();
    const res = await GET(new Request('https://app.example/x?id=abc'));
    expect(await res.json()).toEqual({ id: 'abc', size: 3 });
  });

  it('removes what the output schema does not name', async () => {
    const { GET } = new Api({ auth })
      .on('GET', {
        input: z.object({}),
        output: Widget,
        handle: () => ({ id: 'a', size: 1, secret: 'x' }),
      })
      .handlers();
    const res = await GET(new Request('https://app.example/x'));
    expect(await res.json()).toEqual({ id: 'a', size: 1 });
  });

  it('reads a POST from the JSON body', async () => {
    const { POST } = new Api({ auth })
      .on('POST', {
        input: Widget,
        output: Widget,
        handle: ({ input }) => input,
      })
      .handlers();
    const res = await POST(jsonPost('{"id":"b","size":2}'));
    expect(await res.json()).toEqual({ id: 'b', size: 2 });
  });

  it('lets a path parameter win over a body value of the same name', async () => {
    const { PUT } = new Api({ auth })
      .on('PUT', {
        input: z.object({ id: z.string() }),
        output: z.object({ id: z.string() }),
        handle: ({ input }) => input,
      })
      .handlers();
    const request = new Request('https://app.example/x', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: '{"id":"from-body"}',
    });
    const res = await PUT(request, {
      params: Promise.resolve({ id: 'from-path' }),
    });
    expect(await res.json()).toEqual({ id: 'from-path' });
  });

  it('answers 204 when the handler returns nothing', async () => {
    const { DELETE } = new Api({ auth })
      .on('DELETE', {
        input: z.object({}),
        output: z.void(),
        handle: () => undefined,
      })
      .handlers();
    const res = await DELETE(new Request('https://app.example/x'));
    expect(res.status).toBe(204);
  });

  it('sends the refusal an ApiError thrown in handle', async () => {
    const { GET } = new Api({ auth })
      .on('GET', {
        input: z.object({}),
        output: Widget,
        handle: () => {
          throw ApiError.notFound('widget');
        },
      })
      .handlers();
    const res = await GET(new Request('https://app.example/x'));
    expect(res.status).toBe(404);
  });

  it('exports the methods that were registered, and no others', () => {
    const handlers: Record<string, unknown> = new Api({ auth })
      .on('GET', {
        input: z.object({}),
        output: Widget,
        handle: () => ({ id: '', size: 0 }),
      })
      .handlers();
    expect(Object.keys(handlers)).toEqual(['GET']);
  });

  it('does not add the method to the API it was called on', () => {
    const first = new Api({ auth });
    first.on('GET', {
      input: z.object({}),
      output: Widget,
      handle: () => ({ id: '', size: 0 }),
    });
    expect(Object.keys(first.handlers())).toEqual([]);
  });

  it('is typed as refusing the cases listed in refusedAtCompileTime', () => {
    expect(typeof refusedAtCompileTime).toBe('function');
  });
});

describe('Api answers the same as the REST controller', () => {
  const body = z.object({ id: z.string(), size: z.number() });
  const controllerPost = new ApiController({})
    .on({ method: 'POST', body: { parse: body }, handle: () => ({}) })
    .handlers().POST;
  const apiPost = new Api({ auth })
    .on('POST', { input: body, output: z.object({}), handle: () => ({}) })
    .handlers().POST;

  it('refuses a body that is not JSON the same way', async () => {
    expect(await described(await apiPost(jsonPost('{')))).toEqual(
      await described(await controllerPost(jsonPost('{'))),
    );
  });

  it('refuses a body that does not match the schema the same way', async () => {
    const request = () => jsonPost('{"id":1}');
    expect(await described(await apiPost(request()))).toEqual(
      await described(await controllerPost(request())),
    );
  });

  it('refuses a body in the wrong media type the same way', async () => {
    const request = () =>
      new Request('https://app.example/x', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: '{}',
      });
    expect(await described(await apiPost(request()))).toEqual(
      await described(await controllerPost(request())),
    );
  });

  it('refuses a query that does not match the schema the same way', async () => {
    const query = z.object({ id: z.string() });
    const controllerGet = new ApiController({})
      .on({ method: 'GET', query, handle: () => ({}) })
      .handlers().GET;
    const apiGet = new Api({ auth })
      .on('GET', { input: query, output: z.object({}), handle: () => ({}) })
      .handlers().GET;
    const url = 'https://app.example/x';
    const oldRes = await controllerGet(new Request(url));
    expect(oldRes.status).toBe(400);
    expect(await described(await apiGet(new Request(url)))).toEqual(
      await described(oldRes),
    );
  });

  it('sends the same ApiError refusal', async () => {
    const refuse = () => {
      throw ApiError.forbidden('Not yours.');
    };
    const controllerGet = new ApiController({})
      .on({ method: 'GET', handle: refuse })
      .handlers().GET;
    const apiGet = new Api({ auth })
      .on('GET', { input: z.object({}), output: z.object({}), handle: refuse })
      .handlers().GET;
    const expected = await described(problems.forbidden('Not yours.'));
    expect(
      await described(await apiGet(new Request('https://app.example/x'))),
    ).toEqual(expected);
    expect(
      await described(
        await controllerGet(new Request('https://app.example/x')),
      ),
    ).toEqual(expected);
  });

  it('sends the same 500 problem document for an unexpected error', async () => {
    const fail = () => {
      throw new Error('internal');
    };
    const apiGet = new Api({ auth })
      .on('GET', { input: z.object({}), output: z.object({}), handle: fail })
      .handlers().GET;
    const controllerGet = new ApiController({})
      .on({ method: 'GET', handle: fail })
      .handlers().GET;
    expect(
      await described(await apiGet(new Request('https://app.example/x'))),
    ).toEqual(
      await described(
        await controllerGet(new Request('https://app.example/x')),
      ),
    );
  });
});
