/**
 * @packageDocumentation
 *
 * What the comparison of findings is made of: the finding as a run stores it,
 * what changed between two runs, and what a preview is compared with. The
 * words that only say an environment is a copy are kept here too.
 */

/** One thing a run found. */
export interface RunFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** What one check found, as far as comparing findings goes. */
export interface CheckFindings {
  /** The id of the check, as the catalogue and the rules name it. */
  readonly id: string;
  /** What the check found, each with the severity it was reported at. */
  readonly findings: readonly {
    readonly severity: 'error' | 'warning' | 'hint';
    readonly message: string;
  }[];
}

/** What changed from one run to the next. */
export interface Changes {
  /** Found now, not before. */
  readonly added: readonly RunFinding[];
  /** Found before, not now. */
  readonly fixed: readonly RunFinding[];
}

/** A run of characters that are not lower-case letters or digits. */
export const NON_ALPHANUMERIC_RUN = /[^a-z0-9]+/u;

/** A word made only of digits. */
export const DIGITS_ONLY = /^\d+$/u;

/** The words of an environment name that only say it is a copy, not which service it is. */
export const COPY_WORDS = new Set([
  'preview',
  'previews',
  'pr',
  'staging',
  'review',
  'dev',
  'pull',
  'request',
]);

/** A site of the repository, as far as finding a preview's baseline goes. */
export interface BaselineSite {
  readonly host: string;
  /** The deployment environment that reported the site; null for the others. */
  readonly environment: string | null;
}

/** What the live site's latest run found, and the checks it ran. */
export interface Baseline {
  /** The host of the live site. */
  readonly host: string;
  readonly findings: readonly RunFinding[];
  /** The checks the live site's rules ask for; a preview finding on any other check cannot be compared. */
  readonly levels: ReadonlySet<string>;
}

/** How a preview's findings stand against the baseline. */
export interface Comparison {
  /** The host of the live site compared with. */
  readonly host: string;
  /** Found on the preview and not on the live site: what the change brought. */
  readonly added: readonly RunFinding[];
  /** Found on both: not the change's doing. */
  readonly existing: readonly RunFinding[];
  /** Found on the live site and not on the preview: what the change fixed. */
  readonly fixed: readonly RunFinding[];
  /** Found by a check the live site's rules do not run, so there is nothing to compare with. */
  readonly uncompared: readonly RunFinding[];
}
