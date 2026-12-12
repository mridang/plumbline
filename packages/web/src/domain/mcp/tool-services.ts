/**
 * @packageDocumentation
 *
 * The outside things this app's tools reach for.
 *
 * They sit behind one interface so that a tool can be tested with its own
 * services instead of a Cloudflare environment, and so that building the graph
 * is something a tool asks for rather than something done for every call: a
 * tool that answers from the check catalogue alone never touches it.
 */

import type { DomainsService } from '@/domain/modules/domains';
import type { ReportsService } from '@/domain/modules/reports';
import type { SiteOverview } from '@/domain/workflows';
import type { ToolAnswers } from './tool-answers';
import type { ToolDomainFinder } from './tools/domain-finder';

/**
 * What the tools read from the app's services, declared here so that the
 * endpoint does not import the composition root that builds it. `Services`
 * satisfies it.
 */
export interface ToolGraph {
  /** The stored domains. */
  readonly domains: Pick<DomainsService, 'repository'>;
  /** The stored reports. */
  readonly reports: Pick<ReportsService, 'records'>;
  /** The repositories and their sites, for the list of repositories. */
  readonly siteOverview: Pick<SiteOverview, 'of'>;
  /** Words the answers and finds what a call names. */
  readonly mcp: {
    readonly answers: ToolAnswers;
    readonly finder: ToolDomainFinder;
  };
}

/** What this app's tools reach for. */
export interface ToolServices {
  /**
   * The app's services, handed over when a tool asks for them. A call that
   * needs nothing stored never pays for them.
   */
  readonly graph: () => ToolGraph;
}
