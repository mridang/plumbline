/**
 * @packageDocumentation
 *
 * What a run reports to the repository's workflows: the run itself, the two
 * events that can be sent for it and the most findings an event carries.
 */

/** The most findings carried in an event. */
export const MAX_DISPATCHED = 10;

/** The event sent after every run. */
export const CHECKED_EVENT = 'plumbline.checked';

/** The event sent as well when a run found errors. */
export const FAILED_EVENT = 'plumbline.failed';

/** What a run reports to the repository's workflows. */
export interface DispatchRun {
  readonly repo: string;
  readonly environment: Environment;
  readonly url: string;
  readonly sha: string | null;
  readonly findings: readonly StoredFinding[];
}

/** What is found: a finding of a check, as far as the event reads it. */
export interface StoredFinding {
  /** The id of the hint that found it. */
  readonly id: string;
  /** How serious it is. */
  readonly severity: 'error' | 'warning' | 'hint';
  /** What is wrong. */
  readonly message: string;
}

/** How a run ends. */
export type Conclusion = 'success' | 'failure' | 'neutral';

/** How many findings of each severity a run has. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

/** Whether a run checked the live site or a preview of a branch. */
export type Environment = 'production' | 'preview';
