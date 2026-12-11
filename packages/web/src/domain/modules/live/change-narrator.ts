/**
 * @packageDocumentation
 *
 * What is worth a notification: a site that breaks, is fixed, stops answering,
 * or whose number of problems changes. Pure, so the words are easy to read in
 * a test.
 */

import { intl } from '@/utils/intl';
import type { Counts } from './repositories/events';

/** A notification: its title and its body. */
export interface Message {
  readonly title: string;
  readonly body: string;
}

/** Works out what a check's result is worth telling anyone. */
export class ChangeNarrator {
  /** The problems of a check: errors and warnings (hints are only advice). */
  public problemsIn(counts: Readonly<Counts>): number {
    return counts.errors + counts.warnings;
  }

  /** `1 problem` or `3 problems`. */
  private problems(n: number): string {
    return intl.countOf(n, 'problem');
  }

  /**
   * What to tell the person after a check, or null when nothing changed that
   * matters. `before` is null for a site never checked, and `after` is null when
   * the site did not answer.
   */
  public describeChange(
    host: string,
    before: Readonly<Counts> | null,
    after: Readonly<Counts> | null,
  ): Message | null {
    if (after === null) {
      return {
        title: `${host} did not answer`,
        body: 'The check could not reach the site.',
      };
    }
    if (before === null) {
      return after.errors > 0
        ? {
            title: `${host} is broken`,
            body: `The first check found ${this.problems(this.problemsIn(after))}, ${after.errors} of them errors.`,
          }
        : null;
    }
    if (before.errors === 0 && after.errors > 0) {
      return {
        title: `${host} is broken`,
        body: `Now ${this.problems(this.problemsIn(after))}, ${after.errors} of them errors (was ${this.problemsIn(before)}).`,
      };
    }
    if (before.errors > 0 && after.errors === 0) {
      return {
        title: `${host} is fixed`,
        body: `No errors any more; ${this.problems(this.problemsIn(after))} left (was ${this.problemsIn(before)}).`,
      };
    }
    if (this.problemsIn(before) !== this.problemsIn(after)) {
      return {
        title: `${host} changed`,
        body: `Now ${this.problems(this.problemsIn(after))} (was ${this.problemsIn(before)}).`,
      };
    }
    return null;
  }
}
