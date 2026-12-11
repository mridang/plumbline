/**
 * @packageDocumentation
 *
 * What the edge limiter does with a binding it cannot use: the check that a value
 * is a rate-limit binding at all, and the log line written when a counter fails.
 */

import { errorMessage, logError } from '@/utils/log';
import type { LimitBinding } from '../../limiter/limiter';

/**
 * Whether `value` is a usable binding.
 *
 * @param value - what the environment holds under the name
 * @returns `true` when the value is a usable binding
 */
export function isBinding(value: unknown): value is LimitBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    'limit' in value &&
    typeof value.limit === 'function'
  );
}

/**
 * Log that a counter could not be reached. This is the default for
 * `onCounterFailure`.
 *
 * @param binding - the name of the binding
 * @param error - what went wrong
 */
export function logCounterFailure(binding: string, error: unknown): void {
  logError({
    event: 'edge-limit.counter-failed',
    binding,
    error: errorMessage(error),
  });
}
