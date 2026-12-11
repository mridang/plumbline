/**
 * @packageDocumentation
 *
 * A Cloudflare Rate Limiting binding behind the core {@link Limiter} interface.
 * The answer is `true` when the request may go ahead.
 */

import type { Limiter } from '@/lib/core';

/**
 * The part of a Rate Limiting binding the app uses.
 *
 * @public
 */
export interface LimitBinding {
  /**
   * Count one hit under a key.
   *
   * @param options - what to count
   * @returns whether the hit may go ahead
   */
  limit(options: LimitOptions): Promise<LimitOutcome>;
}

/**
 * What a Rate Limiting binding is asked to count.
 *
 * @public
 */
export interface LimitOptions {
  /** What the hit is counted under, such as a hashed address. */
  readonly key: string;
}

/**
 * The answer of a Rate Limiting binding.
 *
 * @public
 */
export interface LimitOutcome {
  /** Whether the hit may go ahead. */
  readonly success: boolean;
}

/**
 * Counts requests against a Rate Limiting binding.
 *
 * @public
 */
export class BindingLimiter implements Limiter<string, boolean> {
  /**
   * Make a limiter over a binding.
   *
   * @param binding - the Rate Limiting binding
   */
  public constructor(private readonly binding: LimitBinding) {}

  /**
   * Count one request under the key.
   *
   * @param key - what the request is counted under
   * @returns `true` when the request may go ahead
   */
  public async limit(key: string): Promise<boolean> {
    const outcome = await this.binding.limit({ key });
    return outcome.success;
  }
}
