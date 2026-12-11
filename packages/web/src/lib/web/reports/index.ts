/**
 * @packageDocumentation
 *
 * Reading the reports browsers send about a site, from the moment one arrives
 * to the log line it becomes. {@link ReportCollector} reads the body (in either
 * the Reporting API's format or the older CSP one), within a size limit.
 * {@link CspReportParser} boils each report down to a {@link ReportSummary}:
 * the path only, the blocked keyword or origin, and the directive. Reports
 * caused by browser extensions are left out, because they say nothing about the
 * site.
 *
 * The folder holds the parts of that: `summary.ts` (the summary type),
 * `read.ts` (reads the report bodies), `fields.ts` and `text.ts` (read and cut
 * each field), `parser.ts` (the parser) and `collector.ts` (the collector).
 *
 * Every field is untrusted, so each one is cut to a short length and made
 * printable before it is logged.
 *
 * @example
 * ```ts
 * import { ReportCollector } from '@/lib/web/reports';
 *
 * const collector = new ReportCollector('/reports');
 * const response = await collector.answer(request);
 * ```
 */

export { ReportCollector } from './collector';
export { CspReportParser, MAX_REPORTS_PER_REQUEST } from './parser';
export type { ReportSummary } from './summary';
