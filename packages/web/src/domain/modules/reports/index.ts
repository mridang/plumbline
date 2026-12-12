/**
 * @packageDocumentation
 *
 * Reports and runs: listing and reading them, the paths of one, saving the
 * report a person's browser made, and the history of the runs the server made
 * (kept per host, the newest 20) with the reports side by side as one list of
 * runs, newest first. A report is saved against the commit the site was last
 * known to be at, and a site may be run by hand once every five minutes.
 *
 * The module owns the `reports` and `suite_runs` tables and imports no other
 * module: checking a posted report, the manual-run limit and how a domain is
 * addressed come in through ports. Other code imports it only through this
 * barrel and gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { reports } = services();
 * const [latest] = await reports.history.latestRuns(userId, host, 1);
 * const page = await reports.listReports(userId, domainId, 20);
 * ```
 */

export { ReportsService } from './service';
export {
  ReportRepository,
  RunHistoryRepository,
  RunRecords,
  RunRepository,
} from './repository';
export { RUNS_KEPT } from './model';
export type {
  OutcomeResource,
  Report,
  ReportCounts,
  ReportResource,
  ReportSummary,
  Run,
  RunFinding,
  RunKind,
  RunResource,
  RunSummary,
  RunToStore,
  StoredRun,
  SuiteRunKind,
} from './model';
export type {
  CheckedReport,
  Domain,
  DomainAddressing,
  ManualRunLimit,
  NamedOutcome,
  ReportIntake,
  ReportsPorts,
} from './ports';
