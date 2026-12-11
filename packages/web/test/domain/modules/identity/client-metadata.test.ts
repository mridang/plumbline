import { describe, expect, it } from '@jest/globals';

import { ClientMetadataClient } from '@/domain/modules/identity/client-metadata';

/** A client whose `fetch` answers with `answer` and notes what it was asked. */
function clientAnswering(answer: () => Response, asked: string[] = []) {
  return new ClientMetadataClient(async (input) => {
    asked.push(input instanceof Request ? input.url : String(input));
    return answer();
  });
}

describe('fetchResource', () => {
  it('fetches a document from a public https address', async () => {
    const asked: string[] = [];
    const response = await clientAnswering(
      () => new Response('{"client_id":"x"}', { status: 200 }),
      asked,
    ).fetchResource('https://app.example.com/client.json');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"client_id":"x"}');
    expect(asked).toEqual(['https://app.example.com/client.json']);
  });

  it.each([
    ['an http address', 'http://app.example.com/client.json'],
    ['an IP address', 'https://203.0.113.9/client.json'],
    ['a name on this machine', 'https://localhost/client.json'],
  ])('refuses %s without asking anyone', async (_label, address) => {
    const asked: string[] = [];
    const response = await clientAnswering(
      () => new Response('x'),
      asked,
    ).fetchResource(address);
    expect(response.status).toBe(400);
    expect(asked).toEqual([]);
  });

  it('cuts off a document that is too large', async () => {
    const response = await clientAnswering(
      () => new Response('x'.repeat(70_000)),
    ).fetchResource('https://app.example.com/client.json');
    expect(response.status).toBe(502);
  });
});
