import { describe, expect, it } from '@jest/globals';

import { AppHealthCheck } from '@/domain/health';

describe('AppHealthCheck', () => {
  it('has nothing to check beyond the Worker answering', async () => {
    expect(await new AppHealthCheck().check()).toEqual({
      ok: true,
      details: {},
    });
  });
});
