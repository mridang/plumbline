/**
 * @packageDocumentation
 *
 * Reads the fields of a report body. A browser may name a field in either the
 * Reporting API's spelling or the older CSP one, so a reader asks for the names
 * it knows and takes the first that holds text.
 */

/**
 * The body of one report.
 *
 * @public
 */
export type ReportBody = Readonly<Record<string, unknown>>;

/**
 * Reads named fields out of report bodies.
 *
 * @public
 */
export class ReportFields {
  /**
   * A JSON object.
   *
   * @param value - what the browser sent
   * @returns `true` when the value is a JSON object
   */
  public isRecord(value: unknown): value is ReportBody {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * The first of `keys` in `body` that holds text.
   *
   * @param body - a report body
   * @param keys - the names to look for
   * @returns the first text field found, or an empty string
   */
  public field(body: ReportBody, ...keys: readonly string[]): string {
    return (
      keys
        .map((key) => body[key])
        .find((v): v is string => typeof v === 'string') ?? ''
    );
  }
}
