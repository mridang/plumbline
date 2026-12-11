/**
 * @packageDocumentation
 *
 * The summary a report is boiled down to: the fields worth a log line, each
 * already cut and cleaned by the parser.
 */

/**
 * One report, reduced to what is worth a log line.
 *
 * @public
 */
export interface ReportSummary {
  /** `csp-violation`, `deprecation`, `permissions-policy-violation`, … */
  readonly type: string;
  /** The page it happened on: path only. */
  readonly page: string;
  /** What was blocked: `inline`, `eval`, `trusted-types-sink`, or an origin. */
  readonly blocked: string;
  /** The directive that was violated (`script-src-elem`, `require-trusted-types-for`, …). */
  readonly directive: string;
  /** `enforce` or `report`. */
  readonly disposition: string;
  /** The start of the offending code, if the browser gave it. */
  readonly sample: string;
  /** Where in which file, path only, if the browser said. */
  readonly source: string;
}
