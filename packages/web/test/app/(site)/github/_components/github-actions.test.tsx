import { describe, expect, it } from '@jest/globals';
import {
  DisconnectButton,
  callOn,
} from '@/app/(site)/github/_components/github-actions';
import { recordingFetch } from '../../../../helpers/recorder';

import { htmlAt } from '../../../../helpers/render';

describe('callOn', () => {
  it.each(['POST', 'DELETE'] as const)(
    'calls the path with %s and resolves when the endpoint answers ok',
    async (method) => {
      const transport = recordingFetch(
        async () => new Response(null, { status: 204 }),
      );
      await callOn('/api/github/syncs', method, transport);
      expect(transport.calls).toEqual([['/api/github/syncs', { method }]]);
    },
  );

  it('rejects when the endpoint refuses', async () => {
    const transport = recordingFetch(
      async () => new Response('{}', { status: 503 }),
    );
    await expect(callOn('/x', 'POST', transport)).rejects.toBeDefined();
  });
});

describe('the buttons', () => {
  it('offer to disconnect', () => {
    expect(htmlAt(<DisconnectButton />, { pathname: '/github' })).toContain(
      'Disconnect GitHub',
    );
  });
});
