/**
 * @packageDocumentation
 *
 * The Workers runtime's default cache, `caches.default`.
 */

import type { CacheProvider } from '@/lib/core';

/**
 * The Workers runtime's default cache, `caches.default`.
 *
 * @public
 */
export class WorkersCacheProvider implements CacheProvider<Cache> {
  /**
   * Cloudflare's per-colo cache; absent when running under plain Node.
   *
   * @returns the cache, or `undefined` where there is none
   */
  public cache(): Cache | undefined {
    const store: unknown =
      'caches' in globalThis ? globalThis.caches : undefined;
    const cache: unknown =
      typeof store === 'object' && store !== null && 'default' in store
        ? store.default
        : undefined;
    return this.isCache(cache) ? cache : undefined;
  }

  /**
   * Whether a value can be used as the edge cache: it answers `match` and `put`.
   *
   * @param value - what `caches.default` holds
   * @returns `true` when the value answers `match` and `put`
   */
  private isCache(value: unknown): value is Cache {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    return (
      'match' in value &&
      typeof value.match === 'function' &&
      'put' in value &&
      typeof value.put === 'function'
    );
  }
}
