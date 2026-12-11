import { describe, expect, it } from '@jest/globals';

import { BindingLimiter } from '@/lib/cloudflare/limiter';
import { recorder } from '../../../helpers/recorder';

describe('BindingLimiter.limit', () => {
  it('counts the request under its key', async () => {
    const binding = recorder(async (_options: { key: string }) => ({
      success: true,
    }));
    await new BindingLimiter({ limit: binding }).limit('203.0.113.7');
    expect(binding.calls).toEqual([[{ key: '203.0.113.7' }]]);
  });

  it('allows the request when the binding says so', async () => {
    const limiter = new BindingLimiter({
      limit: async () => ({ success: true }),
    });
    expect(await limiter.limit('client')).toBe(true);
  });

  it('refuses the request when the binding says it is over the limit', async () => {
    const limiter = new BindingLimiter({
      limit: async () => ({ success: false }),
    });
    expect(await limiter.limit('client')).toBe(false);
  });
});
