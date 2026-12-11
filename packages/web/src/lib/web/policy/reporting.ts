/**
 * @packageDocumentation
 *
 * Where browsers send reports about a site: what its Content Security Policy
 * blocked, and what a stricter policy would have blocked. The names live in one
 * object so the policy and the `Reporting-Endpoints` header always point at the
 * same place.
 */

/**
 * The reporting group a policy names, unless another is given.
 *
 * @public
 */
export const DEFAULT_REPORT_GROUP = 'csp-endpoint';

/**
 * The address reports are sent to and the group that names it.
 *
 * @public
 */
export class ReportingEndpoints {
  /**
   * Make the endpoints.
   *
   * @param path - the address on this site that accepts reports
   * @param group - the reporting group name
   */
  public constructor(
    private readonly path: string,
    private readonly group: string = DEFAULT_REPORT_GROUP,
  ) {}

  /**
   * The address reports are sent to.
   *
   * @returns the address reports are sent to
   */
  public get reportPath(): string {
    return this.path;
  }

  /**
   * The `Reporting-Endpoints` header value: one named group, our own report
   * address. This is how the current Reporting API learns where a group goes.
   *
   * @returns the `Reporting-Endpoints` header value
   */
  public header(): string {
    return `${this.group}="${this.path}"`;
  }

  /**
   * The two policy directives that say where reports go: `report-to` (the
   * Reporting API) and `report-uri` (older, but the only one some browsers
   * read). A browser that knows both uses `report-to`.
   *
   * @returns the `report-to` and `report-uri` directives
   */
  public directives(): readonly string[] {
    return [`report-to ${this.group}`, `report-uri ${this.path}`];
  }
}
