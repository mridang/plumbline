import { describe, expect, it } from '@jest/globals';

import { USER_AGENT, OutboundFetch } from '@/domain/modules/http';
import { recorder } from '../../../helpers/recorder';

const outboundFetch = new OutboundFetch();

describe('identifiedFetch', () => {
  it('sends the app name as the User-Agent of a plain request', async () => {
    const fetcher = recorder(async (_input: unknown, _init?: RequestInit) =>
      Response.json({}),
    );
    await outboundFetch.identifiedFetch(fetcher)(
      'https://api.github.com/repos',
      {
        headers: { Accept: 'application/json' },
      },
    );
    const sent = new Headers(fetcher.calls[0]?.[1]?.headers);
    expect(sent.get('User-Agent')).toBe(USER_AGENT);
    expect(sent.get('Accept')).toBe('application/json');
  });

  it('keeps the headers of a Request it was given', async () => {
    const fetcher = recorder(async (_input: unknown, _init?: RequestInit) =>
      Response.json({}),
    );
    const request = new Request('https://api.github.com/repos', {
      headers: { Authorization: 'Bearer t' },
    });
    await outboundFetch.identifiedFetch(fetcher, 'acme')(request);
    const sent = new Headers(fetcher.calls[0]?.[1]?.headers);
    expect(sent.get('Authorization')).toBe('Bearer t');
    expect(sent.get('User-Agent')).toBe('acme');
  });
});
