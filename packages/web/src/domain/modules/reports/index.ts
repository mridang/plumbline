/**
 * @packageDocumentation
 *
 * Reports and runs as the API shows them: checking a posted report, listing
 * and reading them, and the paths of one.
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
