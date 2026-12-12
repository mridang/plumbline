import { describe, expect, test } from '@jest/globals';
import {
  Broadcaster,
  HubEventStreams,
  SseEncoder,
  SseResume,
} from '@/domain/modules/streams/service';
import { SSE_HEADERS } from '@/domain/modules/streams/model';
import { DurableObjectChannel } from '@/lib/cloudflare';
import { double } from '../../../helpers/double';
import type { HubNamespace } from '@/domain/modules/streams/model';

/** A broadcaster whose channel reaches the hubs of the namespace. */
function broadcasterOf(hubs: HubNamespace): Broadcaster {
  return new Broadcaster(
    new DurableObjectChannel(
      hubs,
      (userId: string) => userId,
      async (hub, userId) => {
        await hub.notify(userId);
      },
    ),
  );
}

describe('Broadcaster', () => {
  test('wakes the hub named after the repository', async () => {
    const woken: string[] = [];
    const names: string[] = [];
    const hubs = double<HubNamespace>({
      idFromName: (name: string) => {
        names.push(name);
        return name;
      },
      get: () => ({
        notify: async (id: string) => {
          woken.push(id);
        },
        fetch: async () => new Response(),
      }),
    });
    await broadcasterOf(hubs).notify('7');
    expect(names).toEqual(['7']);
    expect(woken).toEqual(['7']);
  });

  test.each([
    [
      'cannot be found',
      {
        idFromName: () => {
          throw new Error('hub down');
        },
        get: () => ({}),
      },
    ],
    [
      'rejects the call',
      {
        idFromName: (name: string) => name,
        get: () => ({
          notify: async () => {
            throw new Error('overloaded');
          },
        }),
      },
    ],
  ])('never fails the caller when the hub %s', async (_label, hubs) => {
    await expect(
      broadcasterOf(double<HubNamespace>(hubs)).notify('7'),
    ).resolves.toBeUndefined();
  });
});

describe('HubEventStreams.open', () => {
  test('forwards to the hub of the person with the resume position and returns its stream', async () => {
    const fetched: { url: string; headers: unknown }[] = [];
    const names: string[] = [];
    const stream = new ReadableStream<Uint8Array>();
    const hubs = double<HubNamespace>({
      idFromName: (name: string) => {
        names.push(name);
        return name;
      },
      get: () => ({
        fetch: async (url: string, init: { headers: unknown }) => {
          fetched.push({ url, headers: init.headers });
          return new Response(stream);
        },
      }),
    });

    const response = await new HubEventStreams(hubs).open('1', 12);

    expect(names).toEqual(['1']);
    expect(fetched).toEqual([
      {
        url: 'https://hub.internal/events/people/1',
        headers: { 'Last-Event-ID': '12' },
      },
    ]);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(response.body).toBe(stream);
  });

  test('asks for only what is new when the client has seen nothing', async () => {
    const fetched: unknown[] = [];
    const hubs = double<HubNamespace>({
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (_url: string, init: { headers: unknown }) => {
          fetched.push(init.headers);
          return new Response(new ReadableStream<Uint8Array>());
        },
      }),
    });

    await new HubEventStreams(hubs).open('1', null);

    expect(fetched).toEqual([{}]);
  });
});

describe('SseResume.parse', () => {
  test.each([
    ['12', undefined, 12],
    [null, '5', 5],
    ['3', '9', 3],
    ['abc', '9', 9],
    [undefined, undefined, null],
    ['-1', 'x', null],
    [' 4 ', null, 4],
  ])('parses resume from %p and %p as %p', (header, query, expected) => {
    expect(new SseResume().parse(header, query)).toBe(expected);
  });
});

const sse = new SseEncoder();

describe('SseEncoder', () => {
  test('encodes a frame with id, event and single-line data', () => {
    expect(sse.frame({ id: 7, event: 'fact', data: { a: 'x\ny' } })).toBe(
      'id: 7\nevent: fact\ndata: {"a":"x\\ny"}\n\n',
    );
  });

  test('omits the parts a frame does not have', () => {
    expect(sse.frame({ event: 'reset' })).toBe('event: reset\n\n');
  });

  test('encodes a heartbeat as a comment', () => {
    expect(sse.heartbeat()).toBe(': heartbeat\n\n');
  });

  test('declares the event stream headers', () => {
    expect(SSE_HEADERS['Content-Type']).toBe('text/event-stream');
    expect(SSE_HEADERS['Cache-Control']).toBe('no-cache');
  });
});
