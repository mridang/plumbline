/**
 * @packageDocumentation
 *
 * What a rule's level does to what it reports. A rule is a check of the
 * catalogue; a level says whether it runs and how loudly it reports, as in
 * ESLint:
 *
 * - `off` turns the rule off,
 * - `warn` and `error` report everything the rule finds as that severity,
 * - `on` reports each finding with the severity the check gave it, except that
 *   a check of the experimental tier never reports more than a warning (a
 *   rule set must not fail a build over a check still being proven; `error`
 *   asks for it by name).
 */

import type { CheckResult, Finding, Level } from './model';
import type { CheckTiers } from './ports';

/** Applies the levels of the rules to what the checks found, and fingerprints a set of levels. */
export class RuleEngine {
  readonly #catalogue: CheckTiers;

  /**
   * Make the engine.
   *
   * @param catalogue - finds a check, to tell its tier
   */
  public constructor(catalogue: CheckTiers) {
    this.#catalogue = catalogue;
  }

  /**
   * The checks' findings as the rules say they are reported: a rule that is off
   * (or is not in the levels at all) reports nothing, `warn` and `error` set the
   * severity of everything the rule found, and `on` keeps each finding's own,
   * except that a check of the experimental tier never reports more than a
   * warning under `on`.
   *
   * @param checks - what the checks found
   * @param levels - the level of every rule that is on, by rule id
   * @returns the findings as they are reported
   */
  public applyLevels(
    checks: readonly CheckResult[],
    levels: ReadonlyMap<string, Level>,
  ): CheckResult[] {
    return checks.map((check) => {
      const level = levels.get(check.id) ?? 'off';
      return {
        id: check.id,
        findings: check.findings.flatMap((found): Finding[] => {
          const severity = severityUnder(level, found.severity);
          const experimental =
            this.#catalogue.findCheck(check.id)?.tier === 'experimental';
          if (level === 'on' && experimental && severity === 'error') {
            return [{ ...found, severity: 'warning' }];
          }
          return severity === null ? [] : [{ ...found, severity }];
        }),
      };
    });
  }

  /**
   * A short fingerprint of the levels, so two runs can tell whether they applied
   * the same rules. The same levels give the same text whatever order they were
   * set in.
   *
   * @param levels - the level of every rule that is on, by rule id
   * @returns sixteen hexadecimal characters
   */
  public async fingerprintOf(
    levels: ReadonlyMap<string, Level>,
  ): Promise<string> {
    const text = JSON.stringify(
      [...levels].toSorted(([a], [b]) => (a < b ? -1 : 1)),
    );
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text),
    );
    return Buffer.from(digest, 0, 8).toString('hex');
  }
}

/**
 * What a level makes of a finding's own severity.
 *
 * @param level - the rule's level
 * @param own - the severity the check gave the finding
 * @returns the severity it is reported with, or null when the level drops it
 */
function severityUnder(
  level: Level,
  own: Finding['severity'],
): Finding['severity'] | null {
  switch (level) {
    case 'off': {
      return null;
    }
    case 'warn': {
      return 'warning';
    }
    case 'error': {
      return 'error';
    }
    case 'on': {
      return own;
    }
    default: {
      return level satisfies never;
    }
  }
}
