/**
 * @packageDocumentation
 *
 * The types an {@link EdgeLimiter} is built from: the environment it reads its
 * bindings from, and the options that name the limits and how callers are told
 * apart.
 */

import type { EdgeLimits } from './classes';
import type { AddressResolver } from '../address';

/**
 * The bindings the Worker may have; absent ones are skipped.
 *
 * @public
 */
export type EdgeLimitEnv = Readonly<Record<string, unknown>>;

/**
 * What an {@link EdgeLimiter} is built from.
 *
 * @public
 */
export interface EdgeLimiterOptions {
  /** The classes, the rule that sorts requests into them, and the session cookie. */
  readonly limits: EdgeLimits;
  /** How a caller's network is worked out; {@link ClientAddress} by default. */
  readonly addresses?: AddressResolver;
  /** Told when a counter could not be reached; logs the failure by default. */
  readonly onCounterFailure?: (binding: string, error: unknown) => void;
}
