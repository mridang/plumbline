import { describe, expect, it } from '@jest/globals';

import { respond } from '@/lib/api/output';
import type { Erased } from '@/lib/api/definition';

const request = new Request('https://app.example/api/items?limit=2');
const TAG = /^"[0-9a-f]{16}"$/u;
const CURSOR = /^https:\/\/app\.example\/api\/items\?limit=2&cursor=/u;

/**
 * An operation with the output options the test needs.
 *
 * @param extra - the options
 * @returns the operation
 */
function operation(extra: Partial<Erased<unknown>> = {}): Erased<unknown> {
  return { handle: () => undefined, ...extra };
}

describe('render', () => {
  it('sends the value as JSON with 200', async () => {
    const view = await respond(operation(), { id: 1 }, request, undefined);
    expect(view.status).toBe(200);
    expect(await view.json()).toEqual({ id: 1 });
  });

  it('sends the view of the value when one is given', async () => {
    const view = await respond(
      operation({ view: (value) => ({ name: value }) }),
      { id: 1 },
      request,
      undefined,
    );
    expect(await view.json()).toEqual({ name: { id: 1 } });
  });

  it('answers 201 when created, and 204 for nothing', async () => {
    const created = await respond(
      operation({ created: true }),
      {},
      request,
      undefined,
    );
    const nothing = await respond(operation(), undefined, request, undefined);
    expect(created.status).toBe(201);
    expect(nothing.status).toBe(204);
  });

  it('sends Location from the origin the app gave', async () => {
    const view = await respond(
      operation({ location: () => '/x/7' }),
      { id: 7 },
      request,
      'https://other.example',
    );
    expect(view.headers.get('location')).toBe('https://other.example/x/7');
  });

  it('sends an ETag of the wire form', async () => {
    const view = await respond(
      operation({ etag: true }),
      { id: 1 },
      request,
      undefined,
    );
    expect(view.headers.get('etag')).toMatch(TAG);
  });

  it('answers 404 with the name when nothing was found and missing is set', async () => {
    await expect(
      respond(operation({ missing: 'item' }), null, request, undefined),
    ).rejects.toMatchObject({ status: 404, detail: 'No such item.' });
  });

  it('writes a page of a list with self and next, and the view of each item', async () => {
    const view = await respond(
      operation({ list: true, view: (item) => ({ n: item }) }),
      { items: [{ id: 'a' }], next: { key: 'k', id: 'a' } },
      request,
      undefined,
    );
    expect(await view.json()).toMatchObject({
      self: 'https://app.example/api/items?limit=2',
      next: expect.stringMatching(CURSOR),
      items: [{ n: { id: 'a' } }],
    });
  });

  it('passes a Response through as it is', async () => {
    const sent = new Response('stream', { status: 202 });
    expect(await respond(operation(), sent, request, undefined)).toBe(sent);
  });
});
