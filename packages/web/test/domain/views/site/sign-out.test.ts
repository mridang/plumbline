import { describe, expect, it } from '@jest/globals';

import { signOut } from '@/domain/views/site/sign-out';
import { recorder, recordingFetch } from '../../../helpers/recorder';

describe('signing out', () => {
  it('ends the session on the server, then goes to the front page', async () => {
    const transport = recordingFetch(() => new Response(null, { status: 204 }));
    const goTo = recorder((_path: string) => undefined);
    await signOut(transport, goTo);
    expect(transport.calls).toEqual([
      ['/api/sessions/self', { method: 'DELETE' }],
    ]);
    expect(goTo.calls).toEqual([['/']]);
  });

  it('goes to the front page even when the request fails', async () => {
    const offline: typeof fetch = async () => {
      throw new Error('offline');
    };
    const goTo = recorder((_path: string) => undefined);
    await signOut(offline, goTo);
    expect(goTo.calls).toEqual([['/']]);
  });
});
