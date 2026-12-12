/**
 * @packageDocumentation
 *
 * What reports need from outside: the intake that checks a posted report, the
 * limit on running a site by hand, and how a domain is addressed. The
 * composition root satisfies them.
 */

/** The site a report or run is for, as far as reports need to know it. */
export interface Domain {
  readonly id: string;
  readonly host: string;
}

/** How one check ended. */
export type CheckStatus = 'failed' | 'warned' | 'passed' | 'skipped';

/** How serious a finding is. */
export type FindingSeverity = 'error' | 'warning' | 'hint' | 'information';

/** One check's outcome with the name of its check. */
export interface NamedOutcome {
  readonly id: string;
  readonly name: string;
  readonly status: CheckStatus;
  readonly reason?: string;
  readonly findings: readonly {
    readonly resource: string;
    readonly message: string;
    readonly level: FindingSeverity;
    readonly snippet?: string;
    readonly language?: string;
    readonly line?: number;
    readonly column?: number;
    readonly links?: readonly { readonly url: string; readonly text: string }[];
  }[];
}

/** A posted report once it is checked: what is kept of it. */
export interface CheckedReport {
  readonly url: string;
  readonly outcomes: readonly Omit<NamedOutcome, 'name'>[];
  readonly passed: number;
  readonly warned: number;
  readonly failed: number;
  readonly skipped: number;
}

/** Checks a posted report and names the outcomes of stored ones. */
export interface ReportIntake {
  /**
   * Check a posted report.
   *
   * @param body - the posted body
   * @param host - the domain's host
   * @returns the report as it is kept, or what is wrong with the body
   */
  parseReportInput(
    body: Readonly<Record<string, unknown>>,
    host: string,
  ):
    | { readonly ok: true; readonly value: CheckedReport }
    | { readonly ok: false; readonly errors: readonly string[] };
  /**
   * The outcomes as the API shows them.
   *
   * @param outcomes - the outcomes as read back from storage
   * @returns the ones that are outcomes, each with its check's name
   */
  outcomeResources(outcomes: readonly unknown[]): NamedOutcome[];
  /**
   * Whether a path segment can be a report id.
   *
   * @param raw - the text from the path
   * @returns whether it can be one
   */
  isReportId(raw: string): boolean;
}

/** How soon a site may be run by hand again. */
export interface ManualRunLimit {
  /**
   * Seconds to wait before the next manual run.
   *
   * @param lastRunAt - when the site was last run by hand
   * @param nowMs - the time now, in milliseconds
   * @returns the seconds to wait, 0 when it may run now
   */
  secondsUntilNextRun(lastRunAt: string | undefined, nowMs: number): number;
  /**
   * The wording of a wait.
   *
   * @param seconds - the wait
   * @returns the sentence
   */
  waitMessage(seconds: number): string;
}

/** What reports know about how a domain is addressed in a path. */
export interface DomainAddressing {
  /**
   * The path of a domain in the API.
   *
   * @param id - the domain's id
   * @returns the path
   */
  domainPath(id: string): string;
}

/** Everything a reports service is given besides its database. */
export interface ReportsPorts {
  readonly intake: ReportIntake;
  readonly limit: ManualRunLimit;
  readonly domains: DomainAddressing;
}
