/**
 * @packageDocumentation
 *
 * What the cooldown needs from the Worker that is not a counter: a way to
 * run work after the response has been sent, and a source of randomness.
 * `src/domain/services.ts` supplies both.
 */

/** Runs work after the response has been sent, so a sweep never delays a scan. */
export type Background = (work: Promise<unknown>) => void;

/** A random number in [0, 1), which decides when idle counters are swept. */
export type Random = () => number;
