import type { Timing } from '../site';

/**
 * Milliseconds as `Server-Timing` wants them: a number with at most one decimal.
 *
 * @param value - the milliseconds
 * @returns the number, written out
 */
function ms(value: number): string {
  return String(Math.round(Math.max(value, 0) * 10) / 10);
}

/**
 * The `Server-Timing` value: the total, the edge cache outcome and, if asked, the app.
 *
 * @param totalMs - how long the shell took in all
 * @param timing - what happened on the way
 * @returns the header's value
 */
export function serverTiming(totalMs: number, timing: Timing): string {
  return [
    `total;dur=${ms(totalMs)}`,
    `edge;desc="${timing.edge}"`,
    ...(timing.appMs === undefined ? [] : [`app;dur=${ms(timing.appMs)}`]),
  ].join(', ');
}
