/**
 * @packageDocumentation
 *
 * Taking in the report a browser posts once a scan has run. The browser runs
 * the checks, so the server cannot vouch for what a report says; the intake
 * only makes sure it is well formed, names real checks, keeps at most 50
 * findings for a check and a few short pieces of text for each, and works the
 * counts out from the statuses instead of taking them from the client. It also
 * shows stored outcomes with the name of their check.
 *
 * The module owns no tables and imports no other module: the checks a report
 * may name and the check of a body for unknown fields come in through ports.
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { intake } = services();
 * const parsed = intake.parseReportInput(body, 'example.com');
 * if (parsed.ok) {
 *   console.log(parsed.value.failed);
 * }
 * ```
 */

export { ReportIntake } from './service';
export { MAX_FINDINGS, MAX_REPORT_BYTES } from './model';
export type {
  OutcomeCounts,
  OutcomeResource,
  OutcomeStatus,
  ReportInput,
  StoredFinding,
  StoredLink,
  StoredOutcome,
} from './model';
export type { BodyFields, CheckCatalogue, Parsed } from './ports';
