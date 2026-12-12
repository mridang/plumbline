/**
 * @packageDocumentation
 *
 * One server-side run of a site: the scanner container scans it, and the
 * outcomes of its checks become what the suite stores and reports.
 */

import { MAX_KEPT_OUTCOMES_BYTES } from './model';
import type {
  CheckResult,
  CheckStatus,
  RunCounts,
  ScannedOutcome,
  ScannedResult,
  SuiteRun,
} from './model';
import type { ReportReader } from './ports';

/**
 * Reads what a scan's checks found. The scanner container runs every check of
 * the catalogue; each check that ran becomes a result named by its id, which is
 * the id a rule in `plumbline.yaml` uses. A check the scanner could not run (it
 * timed out, or it needs a browser) is not a result: it found nothing, and says
 * nothing about the site.
 */
export class CheckResults {
  /** The checks that ran, with their findings; skipped checks are left out. */
  public checksOf(outcomes: readonly ScannedOutcome[]): CheckResult[] {
    return outcomes.flatMap((outcome) =>
      outcome.status === 'skipped'
        ? []
        : [
            {
              id: outcome.id,
              findings: outcome.findings.map((found) => ({
                severity: found.level === 'information' ? 'hint' : found.level,
                message: found.message,
              })),
            },
          ],
    );
  }

  /** The ids of the checks that could not run. */
  public skippedOf(outcomes: readonly ScannedOutcome[]): string[] {
    return outcomes.flatMap((outcome) =>
      outcome.status === 'skipped' ? [outcome.id] : [],
    );
  }
}

/**
 * Whether an outcome has an id that `keep` allows.
 *
 * @param outcome - an outcome read back from storage
 * @param keep - the ids that are allowed
 * @returns whether it has one of them
 */
function hasKeptId(outcome: unknown, keep: ReadonlySet<string>): boolean {
  if (typeof outcome !== 'object' || outcome === null || !('id' in outcome)) {
    return false;
  }
  return typeof outcome.id === 'string' && keep.has(outcome.id);
}

/**
 * The outcomes in a stored outcomes JSON that `keep` allows.
 *
 * @param text - the stored JSON
 * @param keep - the ids that are allowed
 * @returns the JSON of the allowed outcomes, or the text as it was when it cannot be read
 */
function restrictedOutcomes(text: string, keep: ReadonlySet<string>): string {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed)
      ? JSON.stringify(
          parsed.filter((outcome: unknown) => hasKeptId(outcome, keep)),
        )
      : text;
  } catch {
    return text;
  }
}

/** Turns what a scan found into the run the suite stores and reports. */
export class SuiteRunBuilder {
  readonly #reports: ReportReader;
  readonly #checkResults: CheckResults;

  /**
   * Make the builder.
   *
   * @param reports - checks and trims the outcomes kept with a run
   * @param checkResults - reads the checks out of a scan's outcomes
   */
  public constructor(reports: ReportReader, checkResults: CheckResults) {
    this.#reports = reports;
    this.#checkResults = checkResults;
  }

  /** How many of the checks ended each way. */
  public countsOf(outcomes: readonly CheckStatus[]): RunCounts {
    const count = (status: CheckStatus['status']): number =>
      outcomes.filter((outcome) => outcome.status === status).length;
    return {
      passed: count('passed'),
      warned: count('warned'),
      failed: count('failed'),
      skipped: count('skipped'),
    };
  }

  /**
   * The outcomes of a scan as a saved report would hold them (the same checking
   * and trimming a posted report gets), or null when they are not a valid report
   * or are too large to keep with the run.
   */
  public keptOutcomes(scan: Readonly<ScannedResult>): string | null {
    const parsed = this.#reports.parseReportInput(
      { url: scan.finalUrl, outcomes: scan.raw },
      new URL(scan.finalUrl).hostname,
    );
    if (!parsed.ok) {
      return null;
    }
    const text = JSON.stringify(parsed.value.outcomes);
    return text.length <= MAX_KEPT_OUTCOMES_BYTES ? text : null;
  }

  /**
   * The run as the rules see it: only the checks in `enabled` keep their outcome
   * and count. The scanner runs every check of the catalogue, so without this a
   * site would read as failing checks its rules never asked for. A run that
   * lists no statuses (one made by hand elsewhere) is returned as it is.
   */
  public restrictRun(
    run: Readonly<SuiteRun>,
    enabled: ReadonlySet<string>,
  ): SuiteRun {
    if (run.statuses === undefined) {
      return run;
    }
    const statuses = run.statuses.filter((entry) => enabled.has(entry.id));
    return {
      ...run,
      statuses,
      counts: this.countsOf(statuses),
      outcomes:
        run.outcomes === undefined || run.outcomes === null
          ? run.outcomes
          : restrictedOutcomes(run.outcomes, enabled),
    };
  }

  /** The SHA-256 of `text` as hex, computed natively by the runtime. */
  public async sha256Hex(text: string): Promise<string> {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text),
    );
    return Buffer.from(digest).toString('hex');
  }

  /**
   * The run a scan came to. Throws when no check ran at all: a scan where
   * everything was skipped found nothing out, and must not read as a clean site
   * (it would close the issue of a site that has problems).
   */
  public async suiteRunOf(scan: Readonly<ScannedResult>): Promise<SuiteRun> {
    const checks = this.#checkResults.checksOf(scan.outcomes);
    if (checks.length === 0) {
      throw new Error('The scanner ran no checks.');
    }
    const found = checks
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
      .map((check) => [check.id, check.findings]);
    return {
      url: scan.finalUrl,
      status: scan.status,
      hash: await this.sha256Hex(`${scan.status}\n${JSON.stringify(found)}`),
      checks,
      skipped: this.#checkResults.skippedOf(scan.outcomes),
      counts: this.countsOf(scan.outcomes),
      outcomes: this.keptOutcomes(scan),
      statuses: scan.outcomes.map(({ id, status }) => ({ id, status })),
    };
  }
}
