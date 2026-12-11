/**
 * @packageDocumentation
 *
 * The cooldown between scans of one page: a page (its canonical URL, see
 * `target.ts`) may be scanned once every {@link SCAN_COOLDOWN} window, by
 * anyone. A scan sends a few hundred requests to the site from the scanner
 * container, so without it the app could be used to hammer a site, and a page
 * does not change in five minutes. The per-address limit at the edge
 * (`RL_SCAN`) stops one visitor from starting many scans; this stops many
 * visitors from scanning one page.
 *
 * The counters are the shared fixed-window ones in D1 (`lib/rate-limit.ts`),
 * the same the MCP and OAuth limits use. If they cannot be reached the scan
 * goes ahead and the fault is logged: the cooldown is a safeguard, and a
 * database hiccup should not take scanning down.
 */

import { errorMessage, logError } from '@/utils/log';
import { RateLimiter } from '@/utils/limit';
import type { RateDecision, RateLimit, RateLimitStore } from '@/utils/limit';
import type { Clock } from '@/utils/clock';

/** One scan of a page every five minutes. */
export const SCAN_COOLDOWN = {
  name: 'scan-page',
  limit: 1,
  windowSeconds: 300,
} as const satisfies RateLimit;

/** A scan's ticket starts the checks once: each run uses the scanner container. */
export const SCAN_RUN = {
  name: 'scan-run',
  limit: 1,
  windowSeconds: 600,
} as const satisfies RateLimit;

/** The fraction of scans that also sweep away idle counters. */
export const PURGE_PROBABILITY = 0.01;

/** How long, in seconds, a counter must have been idle before a sweep removes it. */
export const PURGE_IDLE_SECONDS = 3600;

/** Counts scans of a page and runs of a scan, and says whether each may go ahead. */
export class ScanCooldownService {
  readonly #store: RateLimitStore;
  readonly #clock: Clock;
  readonly #random: () => number;
  readonly #background: (work: Promise<unknown>) => void;

  /**
   * Make the cooldown.
   *
   * @param store - the shared counters
   * @param clock - where the time comes from
   * @param random - a random number in [0, 1), for deciding when to sweep idle counters
   * @param background - runs work after the response has been sent
   */
  public constructor(
    store: RateLimitStore,
    clock: Clock,
    random: () => number,
    background: (work: Promise<unknown>) => void,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#random = random;
    this.#background = background;
  }

  /**
   * Count a scan of `url` (already canonical) and say whether it may go ahead.
   * Now and then this also sweeps away counters that have been idle for an hour.
   */
  public async claimScan(url: string): Promise<RateDecision> {
    try {
      const limiter = new RateLimiter(this.#store, this.#clock);
      const decision = await limiter.check(SCAN_COOLDOWN, url);
      if (this.#random() < PURGE_PROBABILITY) {
        this.#background(
          (async () => {
            try {
              await limiter.purge(PURGE_IDLE_SECONDS);
            } catch (error) {
              logError({
                event: 'scan.cooldown.purge_failed',
                error: errorMessage(error),
              });
            }
          })(),
        );
      }
      return decision;
    } catch (error) {
      logError({ event: 'scan.cooldown.failed', error: errorMessage(error) });
      return { allowed: true, remaining: 0 };
    }
  }

  /** The sentence a refused scan answers with. */
  public cooldownMessage(url: string, retryAfterSeconds: number): string {
    // eslint-disable-next-line intl/prefer-intl -- the wording "3 min 5 s" is fixed and shown to people, which Intl would phrase differently
    const minutes = Math.floor(retryAfterSeconds / 60);
    const seconds = retryAfterSeconds % 60;
    const secondsPart = seconds === 0 ? '' : ` ${seconds} s`;
    const wait =
      minutes === 0 ? `${seconds} s` : `${minutes} min${secondsPart}`;
    // eslint-disable-next-line intl/prefer-intl -- the wording "try again in 3 min 5 s" is fixed and shown to people, which Intl would phrase differently
    return `${url} was checked less than ${SCAN_COOLDOWN.windowSeconds / 60} minutes ago. A page can be checked once every ${SCAN_COOLDOWN.windowSeconds / 60} minutes; try again in ${wait}.`;
  }

  /**
   * Count a run of the checks for the scan `scanId`. The first run is allowed;
   * another run with the same ticket is not, so one ticket cannot be used to
   * keep the scanner busy. A store that cannot be reached lets the run through,
   * as {@link ScanCooldownService.claimScan} does.
   */
  public async claimRun(scanId: string): Promise<RateDecision> {
    try {
      return await new RateLimiter(this.#store, this.#clock).check(
        SCAN_RUN,
        scanId,
      );
    } catch (error) {
      logError({
        event: 'scan.run.cooldown_failed',
        error: errorMessage(error),
      });
      return { allowed: true, remaining: 0 };
    }
  }
}
