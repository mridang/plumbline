import { describe, expect, it } from '@jest/globals';

import { CloudflareAssets } from '@/lib/cloudflare/assets';
import { recorder } from '../../../helpers/recorder';

describe('CloudflareAssets.fetch', () => {
  it('answers with the response the binding gives for the request', async () => {
    const binding = recorder(async (_request: Request) => new Response('ok'));
    const assets = new CloudflareAssets({ fetch: binding });
    const request = new Request('https://app.example.com/robots.txt');
    const response = await assets.fetch(request);
    expect(await response.text()).toBe('ok');
    expect(binding.calls[0]?.[0]).toBe(request);
  });

  it('passes a not-found answer through unchanged', async () => {
    const assets = new CloudflareAssets({
      fetch: async () => new Response(null, { status: 404 }),
    });
    const response = await assets.fetch(
      new Request('https://app.example.com/missing'),
    );
    expect(response.status).toBe(404);
  });
});
