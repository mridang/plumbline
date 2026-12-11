import { describe, expect, it } from '@jest/globals';

import { FetchPushTransport } from '@/lib/push/transports/fetch';
import { PushServer, withPushServer } from '../push-server';

const STATUSES = { '/gone': 410 };

describe('FetchPushTransport.post', () => {
  it('posts the body with the headers and returns the status', async () => {
    await withPushServer(STATUSES, async (server) => {
      const answer = await new FetchPushTransport(fetch).post(
        server.url('/sub'),
        { 'Content-Encoding': 'aes128gcm', TTL: '60' },
        new Uint8Array([1, 2, 3]),
      );
      expect(answer).toEqual({ status: 201 });
      const [seen] = server.received;
      expect(seen?.method).toBe('POST');
      expect(seen?.headers['content-encoding']).toBe('aes128gcm');
      expect(seen?.headers['ttl']).toBe('60');
      expect([...(seen?.body ?? [])]).toEqual([1, 2, 3]);
    });
  });

  it('reports a refusal as its status rather than failing', async () => {
    await withPushServer(STATUSES, async (server) => {
      expect(
        await new FetchPushTransport(fetch).post(
          server.url('/gone'),
          {},
          new Uint8Array(),
        ),
      ).toEqual({ status: 410 });
    });
  });

  it('sends with the fetch it was given', async () => {
    await withPushServer(STATUSES, async (server) => {
      const urls: string[] = [];
      const transport = new FetchPushTransport(async (input, init) => {
        urls.push(new Request(input).url);
        return fetch(input, init);
      });
      await transport.post(server.url('/own'), {}, new Uint8Array());
      expect(urls).toEqual([server.url('/own')]);
    });
  });

  it('does not follow a redirect to another address', async () => {
    const elsewhere = await PushServer.start();
    const moved = await PushServer.start(
      { '/moved': 307 },
      { '/moved': elsewhere.url('/target') },
    );
    try {
      const answer = await new FetchPushTransport(fetch).post(
        moved.url('/moved'),
        {},
        new Uint8Array([1]),
      );
      expect(answer).toEqual({ status: 307 });
      expect(elsewhere.received).toHaveLength(0);
    } finally {
      await moved.stop();
      await elsewhere.stop();
    }
  });
});
