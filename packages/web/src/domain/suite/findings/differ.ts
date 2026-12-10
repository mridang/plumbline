/**
 * @packageDocumentation
 *
 * What changed between two runs. Checks that found nothing are not stored, and
 * a finding is the same one when its check and message are the same.
 */

import type { CheckResult } from './check-results';
import type { StoredFinding } from './diff';

/** What changed from one run to the next. */
export interface Changes {
  /** Found now, not before. */
  readonly added: readonly StoredFinding[];
  /** Found before, not now. */
  readonly fixed: readonly StoredFinding[];
}

/** Works out what a run found and what changed since the one before. */
export class FindingDiffer {
  /** The findings of a run, flat, without the checks that passed. */
  public findingsOf(checks: readonly CheckResult[]): StoredFinding[] {
    return checks.flatMap((check) =>
      check.findings.map((found) => ({
        id: check.id,
        severity: found.severity,
        message: found.message,
      })),
    );
  }

  /** The findings that appeared and the ones that went away. */
  public diffFindings(
    before: readonly StoredFinding[],
    after: readonly StoredFinding[],
  ): Changes {
    const was = new Set(before.map((found) => this.keyOf(found)));
    const is = new Set(after.map((found) => this.keyOf(found)));
    return {
      added: after.filter((found) => !was.has(this.keyOf(found))),
      fixed: before.filter((found) => !is.has(this.keyOf(found))),
    };
  }

  /** The identity of a finding: its check and its message. */
  private keyOf(found: StoredFinding): string {
    return `${found.id}\n${found.message}`;
  }
}
