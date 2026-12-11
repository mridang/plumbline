import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { foundIn, jsonOf } from '@/lib/webhooks/delivery';
import type { Erased } from '@/lib/webhooks/delivery';
import type { Verified } from '@/lib/webhooks/provider';

const events = { push: z.object({ ref: z.string() }) };
const handler: Erased = { handle: () => undefined };

/**
 * The response a check threw. The check must throw a Response.
 *
 * @param run - the check
 * @returns the response it threw
 */
function responseThrownBy(run: () => void): Response {
  try {
    run();
  } catch (error) {
    if (error instanceof Response) {
      return error;
    }
    throw error;
  }
  throw new Error('the check passed');
}

/**
 * A verified delivery.
 *
 * @param event - the event it names
 * @param body - the body
 * @returns the delivery
 */
function verified(event: string | null, body: string): Verified {
  return { event, deliveryId: 'd-1', body };
}

describe('foundIn', () => {
  const request = new Request('https://app.test/hook');
  const fallback = {
    payload: z.unknown(),
    subscription: handler,
  };

  it('returns the event, its handler and the payload the schema checked', () => {
    const found = foundIn(
      events,
      new Map([['push', handler]]),
      undefined,
      verified('push', '{"ref":"main"}'),
      request,
    );
    expect(found).toEqual({
      event: 'push',
      payload: { ref: 'main' },
      handler,
      request,
    });
  });

  it('answers 202 for an event with no handler and no fallback', () => {
    const res = responseThrownBy(() =>
      foundIn(
        events,
        new Map<string, Erased>(),
        undefined,
        verified('push', '{}'),
        request,
      ),
    );
    expect(res.status).toBe(202);
  });

  it('answers 202 when the delivery names no event and there is no fallback', () => {
    const res = responseThrownBy(() =>
      foundIn(
        events,
        new Map([['push', handler]]),
        undefined,
        verified(null, '{}'),
        request,
      ),
    );
    expect(res.status).toBe(202);
  });

  it('answers 400 for a payload the event schema refuses', () => {
    const res = responseThrownBy(() =>
      foundIn(
        events,
        new Map([['push', handler]]),
        undefined,
        verified('push', '{"ref":3}'),
        request,
      ),
    );
    expect(res.status).toBe(400);
  });

  it('routes an event with no handler of its own to the fallback, unchecked', () => {
    const found = foundIn(
      events,
      new Map<string, Erased>(),
      fallback,
      verified('release', '{"anything":1}'),
      request,
    );
    expect(found).toEqual({
      event: 'release',
      payload: { anything: 1 },
      handler,
      request,
    });
  });

  it('routes a delivery that names no event to the fallback', () => {
    const found = foundIn(
      events,
      new Map([['push', handler]]),
      fallback,
      verified(null, '{}'),
      request,
    );
    expect(found.handler).toBe(handler);
  });

  it('answers 400 for a body that is not JSON, even for the fallback', () => {
    const res = responseThrownBy(() =>
      foundIn(
        events,
        new Map<string, Erased>(),
        fallback,
        verified('release', '{'),
        request,
      ),
    );
    expect(res.status).toBe(400);
  });
});

describe('jsonOf', () => {
  it('parses a JSON body', () => {
    expect(jsonOf('{"a":[1]}')).toEqual({ a: [1] });
  });

  it('answers 400 for a body that is not JSON', () => {
    expect(responseThrownBy(() => jsonOf('{')).status).toBe(400);
  });
});
