/**
 * @packageDocumentation
 *
 * How often scans may happen: the windows the counters use, the sweep of
 * idle counters, and the time between manual runs of one site.
 */

import type { RateLimit } from '@/utils/limit';

/** One scan of a page every five minutes, by anyone. */
export const SCAN_COOLDOWN = {
  name: 'scan-page',
  limit: 1,
  windowSeconds: 300,
} as const satisfies RateLimit;

/** A scan's ticket starts the checks once, because each run uses the scanner container. */
export const SCAN_RUN = {
  name: 'scan-run',
  limit: 1,
  windowSeconds: 600,
} as const satisfies RateLimit;

/** The fraction of scans that also sweep away idle counters. */
export const PURGE_PROBABILITY = 0.01;

/** How long, in seconds, a counter must have been idle before a sweep removes it. */
export const PURGE_IDLE_SECONDS = 3600;

/** The time between two manual runs of one site, in seconds. */
export const MANUAL_RUN_INTERVAL_SECONDS = 300;
