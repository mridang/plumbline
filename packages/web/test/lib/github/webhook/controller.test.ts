import { describe, expect, it } from '@jest/globals';

import { GitHubWebhook } from '@/lib/github';
import { GITHUB_ENV, signed } from '../../../domain/github/github-test-kit';

/** The secret the controller under test is given. */
const SECRET = GITHUB_ENV.GITHUB_WEBHOOK_SECRET;

interface Payload {
  readonly n: number;
}

/** What the handlers were called with, in order. */
const seen: string[] = [];

const hook = new GitHubWebhook<Payload>({ secret: () => SECRET })
  .on({
    event: 'ping',
    handle: ({ payload, deliveryId }) => {
      seen.push(`ping ${payload.n} ${deliveryId}`);
    },
  })
  .on({ event: 'teapot', handle: () => new Response(null, { status: 418 }) })
  .on({
    handle: ({ payload, event }) => {
      seen.push(`other ${event} ${payload.n}`);
    },
  });
const { POST } = hook.handlers();

/**
 * A delivery of an event, signed the way GitHub signs it.
 *
 * @param event - the event, or null for none
 * @param body - the body
 * @param secret - what to sign with
 * @param signature - the whole signature header, instead of the real one
 * @returns the controller's answer
 */
async function send(
  event: string | null,
  body = '{"n":1}',
  secret = SECRET,
  signature = signed(body, secret),
) {
  return POST(
    new Request('https://app.test/hook', {
      method: 'POST',
      headers: {
        ...(event === null ? {} : { 'x-github-event': event }),
        'x-github-delivery': 'd-1',
        'x-hub-signature-256': signature,
      },
      body,
    }),
  );
}

describe('GitHubWebhook', () => {
  it('mounts POST only', () => {
    expect(Object.keys(hook.handlers())).toEqual(['POST']);
  });

  it('answers 202 and runs the handler of the event', async () => {
    seen.length = 0;
    const response = await send('ping');
    expect(response.status).toBe(202);
    expect(seen).toEqual(['ping 1 d-1']);
  });

  it('sends an event nobody lists to the handler without an event', async () => {
    seen.length = 0;
    const response = await send('push', '{"n":2}');
    expect(response.status).toBe(202);
    expect(seen).toEqual(['other push 2']);
  });

  it('lets a handler answer something other than 202', async () => {
    const response = await send('teapot');
    expect(response.status).toBe(418);
  });

  it.each([
    ['signed with another secret', SECRET, undefined, 'other'],
    ['with no sha256= prefix', SECRET, 'abc', undefined],
    [
      'with a signature that is not hex',
      's3cret',
      `sha256=${'z'.repeat(64)}`,
      undefined,
    ],
    ['with a signature that is too short', SECRET, 'sha256=abcd', undefined],
  ])(
    'refuses a delivery %s with 401, before running anything',
    async (_why, _s, signature, secret) => {
      seen.length = 0;
      const response = await send('ping', '{"n":1}', secret, signature);
      expect(response.status).toBe(401);
      expect(seen).toEqual([]);
    },
  );

  it('refuses a delivery with no signature at all', async () => {
    const response = await POST(
      new Request('https://app.test/hook', {
        method: 'POST',
        headers: { 'x-github-event': 'ping' },
        body: '{}',
      }),
    );
    expect(response.status).toBe(401);
  });

  it('answers 400 to a signed body that is not JSON', async () => {
    const response = await send('ping', '{nope');
    expect(response.status).toBe(400);
  });

  it('answers 503 while no secret is set', async () => {
    const off = new GitHubWebhook<Payload>({ secret: () => undefined });
    const response = await off
      .handlers()
      .POST(
        new Request('https://app.test/hook', { method: 'POST', body: '{}' }),
      );
    expect(response.status).toBe(503);
  });

  it('acknowledges an event with no handler and no fallback', async () => {
    const quiet = new GitHubWebhook<Payload>({ secret: () => SECRET });
    const body = '{"n":1}';
    const response = await quiet.handlers().POST(
      new Request('https://app.test/hook', {
        method: 'POST',
        headers: {
          'x-github-event': 'whatever',
          'x-hub-signature-256': signed(body),
        },
        body,
      }),
    );
    expect(response.status).toBe(202);
  });
});
