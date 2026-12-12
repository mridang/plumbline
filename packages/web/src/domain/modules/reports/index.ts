/**
 * @packageDocumentation
 *
 * Reports and runs: checking a posted report, listing and reading them, the
 * paths of one, and the history of the runs the server made (kept per host)
 * and the reports of pull-request previews.
 *
 * @example
 * ```ts
 * const reports = new ReportsService({ checks, limit, domains }, db);
 * const [latest] = await reports.history.latestRuns(userId, host, 1);
 * ```
 */

export { ReportsService, MAX_REPORT_BYTES } from './service';
export type { ReportResource } from './service';
export { runAsReport, suiteRunNumber } from './repositories/runs';
export type { Run, RunKind, RunSummary } from './repositories/runs';
export type {
  Report,
  ReportCounts,
  ReportRepository,
  ReportSummary,
} from './repositories/records';
/** The server's runs of a host: recording one and reading the latest. */
export { RunHistoryRepository, RUNS_KEPT } from './repositories/history';
export type {
  RunToStore,
  StoredRun,
  SuiteRunKind,
} from './repositories/history';
/** A finding as a server run stores it, and the guard for one read back. */
export { isRunFinding } from './repositories/findings';
export type { RunFinding } from './repositories/findings';
/** The reports behind the checks on pull requests. */
export { PreviewReportRepository } from './repositories/previews';
export type { PreviewReportRow } from './repositories/previews';
/** What a run found, compared with the run before and with a live site. */
export { PreviewBaseline } from './findings/baseline';
export type { Baseline, BaselineSite, Comparison } from './findings/baseline';
export { FindingDiffer } from './findings/differ';
export type { Changes } from './findings/differ';
export { CheckResults } from './findings/check-results';
export type { CheckResult, Finding } from './findings/check-results';
/** Turning what a scan came to into the run that is stored and reported. */
export { SuiteRunBuilder } from './run-builder';
export type { CheckStatus, SuiteRun } from './run-builder';
export type { ScannedOutcome, ScannedResult } from './scanned';
export type {
  CheckCatalogue,
  Domain,
  DomainAddressing,
  EnvironmentMatcher,
  ManualRunLimit,
  Parsed,
  ReportsPorts,
} from './ports';
