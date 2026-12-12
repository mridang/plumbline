/**
 * @packageDocumentation
 *
 * What the making of a run needs from outside it: checking the outcomes of a
 * scan the way a posted report is checked. The composition root satisfies the
 * port with the intake module.
 */

/** Checks a scan's outcomes the way a posted report is checked. */
export interface ReportReader {
  /**
   * Check a report made of a scan.
   *
   * @param body - the address that was scanned and the outcomes as the scanner sent them
   * @param host - the host the address must be on
   * @returns the outcomes as they would be kept, or what is wrong with them
   */
  parseReportInput(
    body: Readonly<Record<string, unknown>>,
    host: string,
  ):
    | {
        readonly ok: true;
        readonly value: { readonly outcomes: readonly unknown[] };
      }
    | { readonly ok: false; readonly errors: readonly string[] };
}
