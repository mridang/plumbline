/**
 * @packageDocumentation
 *
 * Works out what one Worker invocation may do for the plan in force. Anything
 * other than `WORKERS_PLAN=paid` means Free, the safe side, so a missing or
 * misspelled setting can never grant more than the account has.
 */

import { FREE_LIMITS, PAID_LIMITS, SCAN_CONCURRENCY } from './model';
import type { Limits } from './model';

/** Reads the plan from the Worker's settings and runs work within what it allows. */
export class PlanLimits {
  /**
   * The limits with no more scans at once than the scanner container takes,
   * whatever the plan would allow.
   *
   * @param limits - the plan's limits
   * @returns the same limits, with the concurrency capped at {@link SCAN_CONCURRENCY}
   */
  public scanLimits(limits: Readonly<Limits>): Limits {
    return {
      ...limits,
      concurrency: Math.min(limits.concurrency, SCAN_CONCURRENCY),
    };
  }

  /**
   * The limits for the plan named in `WORKERS_PLAN`.
   *
   * @param env - the Worker's settings
   * @returns the Paid limits for `paid` in any case, the Free limits for anything else
   */
  public readLimits(env: Readonly<{ WORKERS_PLAN?: string }>): Limits {
    return env.WORKERS_PLAN?.trim().toLowerCase() === 'paid'
      ? PAID_LIMITS
      : FREE_LIMITS;
  }

  /**
   * Run `task` for each item, at most `size` at a time.
   *
   * @param items - what to run the task for
   * @param size - how many tasks may run at the same time; below one counts as one
   * @param task - the work for one item
   * @returns the results, in the order of the items
   */
  public async inBatches<T, R>(
    items: readonly T[],
    size: number,
    task: (item: T) => Promise<R>,
  ): Promise<R[]> {
    if (items.length === 0) {
      return [];
    }
    const step = Math.max(1, size);
    return [
      ...(await Promise.all(
        items.slice(0, step).map(async (item) => task(item)),
      )),
      ...(await this.inBatches(items.slice(step), size, task)),
    ];
  }
}
