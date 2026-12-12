/**
 * @packageDocumentation
 *
 * The limits on scanning. {@link CooldownService} is the cooldown between
 * scans of one page: a page (its canonical URL) may be scanned once every
 * five minutes, by anyone. A scan sends a few hundred requests to the site
 * from the scanner container, so without it the app could be used to hammer a
 * site, and a page does not change in five minutes. The per-address limit at
 * the edge stops one visitor from starting many scans; this stops many
 * visitors from scanning one page. {@link ManualRunLimit} is the same rule
 * seen from a site's history: how often a person may run a site's checks by
 * hand.
 *
 * The counters are the shared fixed-window ones in D1, the same the MCP and
 * OAuth limits use. If they cannot be reached the scan goes ahead and the
 * fault is logged: the cooldown is a safeguard, and a database hiccup should
 * not take scanning down.
 */

import { errorMessage, logError } from '@/utils/log';
import { RateLimiter } from '@/utils/limit';
import {
  MANUAL_RUN_INTERVAL_SECONDS,
  PURGE_IDLE_SECONDS,
  PURGE_PROBABILITY,
  SCAN_COOLDOWN,
  SCAN_RUN,
} from './model';
import type { Background, Random } from './ports';
import type { RateDecision, RateLimitStore } from '@/utils/limit';
import type { Clock } from '@/utils/clock';

/**
 * Counts scans of a page and runs of a scan, and says whether each may go
 * ahead. A store that cannot be reached lets the scan through.
 */
export class CooldownService {
  readonly #store: RateLimitStore;
  readonly #clock: Clock;
  readonly #random: Random;
  readonly #background: Background;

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
    random: Random,
    background: Background,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#random = random;
    this.#background = background;
  }

  /**
   * Count a scan of `url` (already canonical) and say whether it may go ahead.
   * Now and then this also sweeps away counters that have been idle for an hour.
   *
   * @param url - the canonical address
   * @returns whether it may go ahead, and when to try again if not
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

  /**
   * The sentence a refused scan answers with.
   *
   * @param url - the address that was refused
   * @param retryAfterSeconds - how long to wait
   * @returns the sentence
   */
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
   * as {@link CooldownService.claimScan} does.
   *
   * @param scanId - the signed id of the scan
   * @returns whether the run may go ahead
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

/**
 * Works out when a site may be scanned by hand again. Runs the server starts
 * (a deployment, the daily re-check) are not limited by it.
 */
export class ManualRunLimit {
  /**
   * The moment (in milliseconds) the site may be run by hand again, given when
   * it last was (`lastRunAt`, an ISO time); 0 when it never was, or the time is
   * unreadable.
   *
   * @param lastRunAt - when the site was last run, as an ISO time
   * @returns the moment, in milliseconds since the epoch
   */
  public nextRunAt(lastRunAt?: string): number {
    if (lastRunAt === undefined) {
      return 0;
    }
    const last = Date.parse(lastRunAt);
    return Number.isNaN(last) ? 0 : last + MANUAL_RUN_INTERVAL_SECONDS * 1000;
  }

  /**
   * How many whole seconds remain until `untilMs`, rounded up so a part-second
   * still counts, and never more than the interval (a clock that reads before
   * the last run does not make the wait longer); 0 once it has come.
   *
   * @param untilMs - the moment the site may be run again
   * @param nowMs - the present
   * @returns the seconds to wait
   */
  public secondsLeft(untilMs: number, nowMs: number): number {
    return Math.min(
      MANUAL_RUN_INTERVAL_SECONDS,
      Math.max(0, Math.ceil((untilMs - nowMs) / 1000)),
    );
  }

  /**
   * How many whole seconds remain before the site may be run by hand again,
   * given when it last was and the time now in milliseconds; 0 when it may be
   * run now, or was never run.
   *
   * @param lastRunAt - when the site was last run, as an ISO time
   * @param nowMs - the present
   * @returns the seconds to wait
   */
  public secondsUntilNextRun(
    lastRunAt: string | undefined,
    nowMs: number,
  ): number {
    return this.secondsLeft(this.nextRunAt(lastRunAt), nowMs);
  }

  /**
   * A wait as minutes and seconds, as a clock reads it.
   *
   * @param seconds - the wait
   * @returns the wait, so that 299 is "4:59"
   */
  public formatCountdown(seconds: number): string {
    const rest = String(seconds % 60).padStart(2, '0');
    return `${Math.floor(seconds / 60)}:${rest}`;
  }

  /**
   * The sentence a refused run answers with, and the button shows.
   *
   * @param seconds - the wait
   * @returns the sentence
   */
  public waitMessage(seconds: number): string {
    // eslint-disable-next-line intl/prefer-intl -- the wording "4 min 59 s" is fixed and shown to people, which Intl would phrase differently
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    const restPart = rest === 0 ? '' : ` ${rest} s`;
    const wait = minutes === 0 ? `${rest} s` : `${minutes} min${restPart}`;
    // eslint-disable-next-line intl/prefer-intl -- the wording "try again in 4 min 59 s" is fixed and shown to people, which Intl would phrase differently
    return `The checks were run by hand less than ${MANUAL_RUN_INTERVAL_SECONDS / 60} minutes ago. A site can be run once every ${MANUAL_RUN_INTERVAL_SECONDS / 60} minutes; try again in ${wait}.`;
  }
}
