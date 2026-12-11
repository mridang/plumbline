/**
 * @packageDocumentation
 *
 * One row of the dashboard's table. It is kept apart from the rules that sort
 * and narrow the rows so that those rules and the filter can each import it.
 */

import type { ChecksControl } from './checks-control';
import type { SiteStatus } from '@/domain/workflows';

/** One site of the dashboard with what is known about its repository. */
export interface SiteRow {
  /** Unique across the table. */
  readonly key: string;
  /** The repository, or null for a site added by hand. */
  readonly repo: string | null;
  readonly site: SiteStatus;
  /** How many issues are open for the repository's checks. */
  readonly openIssues: number;
  /** Whether checks are turned off for the repository. */
  readonly paused: boolean;
  /** What the viewer may do with the repository's checks switch. */
  readonly control: ChecksControl;
}
