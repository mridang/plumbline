/**
 * @packageDocumentation
 *
 * What the wording module needs from outside it: the catalogue of checks,
 * whose names and descriptions an issue quotes, and the judgement of how a
 * preview compares with its live site. The composition root satisfies each
 * port with an object built from another module's service, so this module
 * imports no other module.
 */

import type { Comparison } from './model';

/** One check of the catalogue, as far as the words of an issue go. */
export interface IssueCheck {
  readonly name: string;
  readonly description: string;
  /** Where the rule comes from, when the check links it. */
  readonly reference?: string;
  /** Who usually makes the fix (the web server, the DNS zone, ...). */
  readonly fixer?: string;
}

/** The checks an issue can be about. */
export interface CheckLookup {
  /**
   * The check with this id.
   *
   * @param id - the check's id
   * @returns the check, or undefined for an id that is not a check
   */
  lookup(id: string): IssueCheck | undefined;
  /**
   * Whether `id` names a check of the catalogue.
   *
   * @param id - the id
   * @returns whether it is a check
   */
  has(id: string): boolean;
}

/** How a preview compared with its live site ends. */
export interface ComparisonJudge {
  /**
   * The conclusion of a check run for a comparison.
   *
   * @param comparison - how the preview's findings stand against the live site
   * @returns how the check ends
   */
  comparisonConclusion(
    comparison: Readonly<Comparison>,
  ): 'success' | 'failure' | 'neutral';
}
