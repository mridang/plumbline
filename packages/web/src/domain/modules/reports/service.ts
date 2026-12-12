/**
 * @packageDocumentation
 *
 * Reports on the wire: the representation `/api/domains/{id}/reports` sends,
 * and saving the outcome a browser posts once a scan has run. Only one run by
 * hand is allowed per site every five minutes, whatever started it, and a
 * report is saved against the commit the site was last known to be at.
 */

import { ApiError } from '@/lib/api';
import {
  ReportRepository,
  RunHistoryRepository,
  RunRecords,
  RunRepository,
} from './repository';
import type {
  ManualRunLimit,
  Domain,
  DomainAddressing,
  ReportIntake,
  ReportsPorts,
} from './ports';
import type {
  Report,
  ReportResource,
  ReportSummary,
  Run,
  RunResource,
  RunSummary,
} from './model';
import type { Database } from '@/lib/cloudflare';
import type { Slice } from '@/lib/api';

/** Reads the ids of runs, to tell a server run's id from a report's. */
const runRecords = new RunRecords();

/**
 * Reads and writes reports and runs on the wire: listing them, and saving
 * the outcome of a scan a browser ran. Only one run by hand is allowed per site
 * every five minutes, whatever started it, and a report is saved against the
 * commit the site was last known to be at.
 */
export class ReportsService {
  /** The stored reports. */
  public readonly records: ReportRepository;
  /** The stored runs, the reports and the server's runs together. */
  public readonly runs: RunRepository;
  /** The server's own runs, which a report is dated against. */
  public readonly history: RunHistoryRepository;
  readonly #intake: ReportIntake;
  readonly #limit: ManualRunLimit;
  readonly #domains: DomainAddressing;
  readonly #reports: ReportRepository;
  readonly #runs: RunRepository;

  /**
   * Make the service.
   *
   * @param ports - the intake of reports, the manual-run limit and how domains are addressed
   * @param db - the database the reports and runs are stored in
   */
  public constructor(ports: ReportsPorts, db: Database) {
    this.#intake = ports.intake;
    this.#limit = ports.limit;
    this.#domains = ports.domains;
    this.records = new ReportRepository(db);
    this.runs = new RunRepository(db);
    this.history = new RunHistoryRepository(db);
    this.#reports = this.records;
    this.#runs = this.runs;
  }

  /**
   * The API's view of a stored report.
   *
   * @param report - the stored report
   * @returns the report with each outcome named
   */
  public reportResource(report: Readonly<Report>): ReportResource {
    const { outcomes, ...summary } = report;
    return { ...summary, outcomes: this.#intake.outcomeResources(outcomes) };
  }

  /**
   * Whether a path segment can be a report id (the ids are UUIDs).
   *
   * @param raw - the text from the path
   * @returns whether it can be one
   */
  public isReportId(raw: string): boolean {
    return this.#intake.isReportId(raw);
  }

  /**
   * The path of a report.
   *
   * @param domainId - the domain's id
   * @param reportId - the report's id
   * @returns its path
   */
  public reportPath(domainId: string, reportId: string): string {
    return `${this.#domains.domainPath(domainId)}/reports/${reportId}`;
  }

  /**
   * A page of a domain's runs, newest first.
   *
   * @param uid - the signed-in person's id
   * @param domain - the domain
   * @param limit - the page size
   * @param after - where the page starts after, when it is not the first
   * @returns the page and where the next one starts
   */
  public async listRuns(
    uid: number,
    domain: Readonly<Domain>,
    limit: number,
    after?: Readonly<{ key: string; id: string }>,
  ): Promise<Slice<RunSummary>> {
    const found = await this.#runs.listRuns(
      uid,
      { domainId: domain.id, host: domain.host },
      limit + 1,
      after ? { ran_at: after.key, id: after.id } : undefined,
    );
    const items = found.slice(0, limit);
    const last = items.at(-1);
    return found.length > limit && last
      ? { items, next: { key: last.ran_at, id: last.id } }
      : { items };
  }

  /**
   * One run of a domain with its outcomes.
   *
   * @param uid - the signed-in person's id
   * @param domain - the domain
   * @param runId - the run's id from the path
   * @returns the run, or undefined when the id cannot be one or there is none
   */
  public async getRun(
    uid: number,
    domain: Readonly<Domain>,
    runId: string,
  ): Promise<Run | undefined> {
    return this.isRunId(runId)
      ? this.#runs.getRun(
          uid,
          { domainId: domain.id, host: domain.host },
          runId,
        )
      : undefined;
  }

  /**
   * Whether a text can be the id of a run: a report's id, or a suite run's number.
   *
   * @param raw - the text from the path
   * @returns whether it can be one
   */
  public isRunId(raw: string): boolean {
    return this.isReportId(raw) || runRecords.suiteRunNumber(raw) !== undefined;
  }

  /**
   * The API's view of a run.
   *
   * @param run - the stored run
   * @returns the run with its outcomes named
   */
  public runResource(run: Readonly<Run>): RunResource {
    return { ...run, outcomes: this.#intake.outcomeResources(run.outcomes) };
  }

  /**
   * A page of a domain's reports, newest first.
   *
   * @param uid - the signed-in person's id
   * @param domainId - the domain's id
   * @param limit - the page size
   * @param after - where the page starts after, when it is not the first
   * @returns the page and where the next one starts
   */
  public async listReports(
    uid: number,
    domainId: string,
    limit: number,
    after?: Readonly<{ key: string; id: string }>,
  ): Promise<Slice<ReportSummary>> {
    const found = await this.#reports.listReports(
      uid,
      domainId,
      limit + 1,
      after ? { created_at: after.key, id: after.id } : undefined,
    );
    const items = found.slice(0, limit);
    const last = items.at(-1);
    return found.length > limit && last
      ? { items, next: { key: last.created_at, id: last.id } }
      : { items };
  }

  /**
   * Check and save a report the person's browser made.
   *
   * @param uid - the signed-in person's id
   * @param domain - the domain it is for
   * @param body - the posted report
   * @returns the saved report
   * @throws {ApiError} a 400 for a report that is not valid, a 429 when the site was run by hand in the last five minutes
   */
  public async submitReport(
    uid: number,
    domain: Readonly<Domain>,
    body: Readonly<Record<string, unknown>>,
  ): Promise<Report> {
    const input = this.#intake.parseReportInput(body, domain.host);
    if (!input.ok) {
      throw ApiError.badRequest('The report is not valid.', input.errors);
    }
    const wait = this.#limit.secondsUntilNextRun(
      await this.#runs.lastManualRunAt(uid, domain.id),
      Date.now(),
    );
    if (wait > 0) {
      throw ApiError.rateLimited(this.#limit.waitMessage(wait), wait);
    }
    const latest = await this.history.latestRuns(uid, domain.host, 1);
    return this.#reports.saveReport(
      uid,
      domain.id,
      input.value,
      latest[0]?.sha ?? null,
    );
  }
}
