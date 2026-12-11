import { afterEach, describe, expect, it } from '@jest/globals';

import { WorkersCacheProvider } from '@/lib/cloudflare/cache/workers';

describe('WorkersCacheProvider.cache', () => {
  const original = globalThis.caches;
  afterEach(() => {
    Reflect.set(globalThis, 'caches', original);
  });

  it('is absent where there is no Workers cache (plain Node)', () => {
    Reflect.set(globalThis, 'caches', undefined);
    expect(new WorkersCacheProvider().cache()).toBeUndefined();
  });

  it('is the default cache when the runtime has one', () => {
    const fake = { match: async () => undefined, put: async () => undefined };
    Reflect.set(globalThis, 'caches', { default: fake });
    expect(new WorkersCacheProvider().cache()).toBe(fake);
  });

  it('ignores something that is not a cache', () => {
    Reflect.set(globalThis, 'caches', { default: {} });
    expect(new WorkersCacheProvider().cache()).toBeUndefined();
  });
});
