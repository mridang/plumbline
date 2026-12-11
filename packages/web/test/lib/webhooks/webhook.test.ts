import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { GitHubProvider } from '@/lib/webhooks/providers/github';
import { Webhook } from '@/lib/webhooks/webhook';
import { githubSignature } from '../../helpers/github-signature';

const SECRET = 'whsec-test';
const events = {
  push: z.object({ ref: z.string() }),
  ping: z.object({ zen: z.string() }),
};

/**
 * A delivery, signed with the test secret unless a signature is given.
 *
 * @param event - the event name
 * @param body - the JSON body text
 * @param signature - the signature header to send instead
 * @returns the request
 */
async function delivery(
  event: string,
  body: string,
  signature?: string,
): Promise<Request> {
  return new Request('https://app.example/hook', {
    method: 'POST',
    headers: {
      'x-github-event': event,
      'x-github-delivery': 'delivery-1',
      'x-hub-signature-256': signature ?? (await githubSignature(SECRET, body)),
    },
    body,
  });
}

/**
 * A webhook for the test events, whose secret is the test secret.
 *
 * @returns the webhook
 */
function hook() {
  return new Webhook({ auth: new GitHubProvider(() => SECRET, events) });
}

/**
 * Takes a number, so passing it a payload's string fails to compile.
 *
 * @param value - a number
 */
function takesNumber(value: number): void {
  expect(value).toBeGreaterThan(0);
}

/**
 * Compile-time cases. Each `@ts-expect-error` is a use the types must refuse; the
 * function is never called, so it only has to compile.
 *
 * @returns nothing
 */
/* eslint-disable @typescript-eslint/no-unsafe-return -- the lines that the compiler refuses are never run */
function refusedAtCompileTime(): boolean {
  const base = hook().on('push', { handle: () => undefined });
  // @ts-expect-error an event cannot be handled twice
  base.on('push', { handle: () => undefined });
  // @ts-expect-error the provider does not send an event called nope
  hook().on('nope', { handle: () => undefined });
  // @ts-expect-error the payload has no field called nope
  hook().on('push', { handle: ({ input }) => input.nope });
  // @ts-expect-error the payload's ref is a string, not a number
  hook().on('push', { handle: ({ input }) => takesNumber(input.ref) });
  return true;
}
/* eslint-enable @typescript-eslint/no-unsafe-return -- end of the compile-time cases */

describe('Webhook.handlers', () => {
  it('passes the payload and caller to the handler and answers 202', async () => {
    const seen: unknown[] = [];
    const { POST } = hook()
      .on('push', {
        handle: ({ input, caller }) => {
          seen.push([input.ref, caller]);
        },
      })
      .handlers();
    const res = await POST(await delivery('push', '{"ref":"main"}'));
    expect(res.status).toBe(202);
    expect(seen).toEqual([
      ['main', { event: 'push', deliveryId: 'delivery-1' }],
    ]);
  });

  it('answers 503 when no secret is set', async () => {
    const { POST } = new Webhook({
      auth: new GitHubProvider(() => undefined, events),
    })
      .on('push', { handle: () => undefined })
      .handlers();
    const res = await POST(await delivery('push', '{"ref":"x"}'));
    expect(res.status).toBe(503);
  });

  it('answers 401 for a delivery that is not signed with the secret', async () => {
    const { POST } = hook()
      .on('push', { handle: () => undefined })
      .handlers();
    const res = await POST(await delivery('push', '{"ref":"x"}', 'sha256=00'));
    expect(res.status).toBe(401);
  });

  it('answers 400 for a signed body that is not JSON', async () => {
    const { POST } = hook()
      .on('push', { handle: () => undefined })
      .handlers();
    const res = await POST(await delivery('push', '{'));
    expect(res.status).toBe(400);
  });

  it('answers 400 for a payload the event schema refuses, and runs no handler', async () => {
    const ran: boolean[] = [];
    const { POST } = hook()
      .on('push', {
        handle: () => {
          ran.push(true);
        },
      })
      .handlers();
    const res = await POST(await delivery('push', '{"ref":3}'));
    expect(res.status).toBe(400);
    expect(ran).toEqual([]);
  });

  it('answers 202 and ignores an event nothing handles', async () => {
    const { POST } = hook()
      .on('push', { handle: () => undefined })
      .handlers();
    const res = await POST(await delivery('ping', '{"zen":"ok"}'));
    expect(res.status).toBe(202);
  });

  it('answers 202 for an event the provider does not send either', async () => {
    const { POST } = hook()
      .on('push', { handle: () => undefined })
      .handlers();
    const res = await POST(await delivery('release', '{}'));
    expect(res.status).toBe(202);
  });

  it('sends an event with no handler of its own to otherwise, unchecked', async () => {
    const seen: unknown[] = [];
    const { POST } = hook()
      .otherwise(z.unknown(), {
        handle: ({ input, caller }) => {
          seen.push([input, caller.event]);
        },
      })
      .handlers();
    const res = await POST(await delivery('release', '{"anything":1}'));
    expect(res.status).toBe(202);
    expect(seen).toEqual([[{ anything: 1 }, 'release']]);
  });

  it('answers with the Response a handler returns', async () => {
    const { POST } = hook()
      .on('push', {
        handle: () => new Response('teapot', { status: 418 }),
      })
      .handlers();
    const res = await POST(await delivery('push', '{"ref":"main"}'));
    expect(res.status).toBe(418);
    expect(await res.text()).toBe('teapot');
  });

  it('gives the handler the request it came in', async () => {
    const seen: string[] = [];
    const { POST } = hook()
      .on('push', {
        handle: ({ request }) => {
          seen.push(request.url);
        },
      })
      .handlers();
    await POST(await delivery('push', '{"ref":"main"}'));
    expect(seen).toEqual(['https://app.example/hook']);
  });

  it('exports one POST handler', () => {
    const routes = hook()
      .on('push', { handle: () => undefined })
      .handlers();
    expect(Object.keys(routes)).toEqual(['POST']);
  });

  it('is typed as refusing the cases listed in refusedAtCompileTime', () => {
    expect(refusedAtCompileTime()).toBe(true);
  });
});
