/**
 * @packageDocumentation
 *
 * The rule sets that ship with the app, and what a rule's level does to what it
 * reports. A rule is a check of the catalogue; a level says whether it runs and
 * how loudly it reports, as in ESLint:
 *
 * - `off` turns the rule off,
 * - `warn` and `error` report everything the rule finds as that severity,
 * - `on` reports each finding with the severity the check gave it, except that
 *   a check of the experimental tier never reports more than a warning (a
 *   rule set must not fail a build over a check still being proven; `error`
 *   asks for it by name).
 *
 * The rule sets are worked out from the catalogue (`checks/sets.ts`):
 * `plumbline:recommended`, what a site with no configuration file gets, the
 * advanced, experimental and all sets, one set of each tier for every section
 * and the profiles. A rule that is not in any rule set is off until the
 * configuration file turns it on.
 */

import { findCheck, RULE_SET_DEFS } from '@/domain/modules/checks';
import type { CheckResult, Finding } from '../findings/check-results';

/** How a rule reports. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** A rule set: the levels it sets, by rule id. */
export type RuleSet = Readonly<Record<string, Level>>;

/** The rule sets that ship with the app, by the name a configuration file extends. */
export const RULE_SETS: Readonly<Record<string, RuleSet>> = Object.fromEntries(
  RULE_SET_DEFS.map((set) => [
    set.id,
    Object.fromEntries(set.members.map((id) => [id, 'on' as const])),
  ]),
);

/** The rule set a site with no configuration uses. */
export const DEFAULT_RULE_SET = 'plumbline:recommended';

/** Applies the levels of the rules to what the checks found. */
export class RuleEngine {
  /**
   * The checks' findings as the rules say they are reported: a rule that is off
   * (or is not in the levels at all) reports nothing, `warn` and `error` set the
   * severity of everything the rule found, and `on` keeps each finding's own.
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
          const severity = this.severityUnder(level, found.severity);
          const experimental = findCheck(check.id)?.tier === 'experimental';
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

  /** What a level makes of a finding's own severity, or null when the level drops it. */
  private severityUnder(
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
}
