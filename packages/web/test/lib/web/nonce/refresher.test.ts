import { describe, expect, it } from '@jest/globals';

import { NonceRefresher } from '@/lib/web/nonce/refresher';

const refresher = new NonceRefresher();

const stored = () =>
  new Response('<script nonce="old1"></script><script nonce="old1"></script>', {
    headers: {
      'content-type': 'text/html',
      'content-security-policy': "script-src 'nonce-old1' 'strict-dynamic'",
    },
  });

describe('NonceRefresher.refresh', () => {
  it('puts the new nonce in every script and in the policy, and the old one nowhere', async () => {
    const out = await refresher.refresh(
      stored(),
      'new2',
      "script-src 'nonce-new2' 'strict-dynamic'",
    );
    expect(await out.text()).toBe(
      '<script nonce="new2"></script><script nonce="new2"></script>',
    );
    expect(out.headers.get('content-security-policy')).toBe(
      "script-src 'nonce-new2' 'strict-dynamic'",
    );
  });

  it('keeps the status and the other headers', async () => {
    const out = await refresher.refresh(
      stored(),
      'new2',
      "script-src 'nonce-new2'",
    );
    expect(out.status).toBe(200);
    expect(out.headers.get('content-type')).toBe('text/html');
  });

  it('returns a page whose policy has no nonce as it is', async () => {
    const plain = new Response('<p>x</p>', {
      headers: { 'content-type': 'text/html' },
    });
    expect(
      await refresher.refresh(plain, 'new2', "script-src 'nonce-new2'"),
    ).toBe(plain);
  });
});
