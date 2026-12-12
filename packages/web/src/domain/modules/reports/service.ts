/**
 * @packageDocumentation
 *
 * Reports on the wire: the representation `/api/domains/{id}/reports` sends,
 * and checking the outcome a browser posts once a scan has run. The browser
 * runs the checks, so the server cannot vouch for what it says; it only makes
 * sure the report is well formed, names real checks and is of a sane size.
 */

import { z } from 'zod';

import { ApiError } from '@/lib/api';
import { RunRepository, RunRecords } from './repositories/runs';
import { ReportRepository } from './repositories/records';
import { RunHistoryRepository } from './repositories/history';
import { PreviewReportRepository } from './repositories/previews';
import type {
  CheckCatalogue,
  Domain,
  DomainAddressing,
  ManualRunLimit,
  Parsed,
  ReportsPorts,
} from './ports';
import type {
  Report,
  ReportCounts,
  ReportSummary,
} from './repositories/records';
import type { Run, RunSummary } from './repositories/runs';
import type { Database } from '@/lib/cloudflare';
import type { Slice } from '@/lib/api';

const runRecords = new RunRecords();

/** An http or https address. */
const HTTP_URL = /^https?:\/\//u;

/** A UUID in its lower-case text form. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** How one check ended. */
export type OutcomeStatus = 'failed' | 'warned' | 'passed' | 'skipped';

const STATUSES: readonly OutcomeStatus[] = [
  'failed',
  'warned',
  'passed',
  'skipped',
];

/** How serious a finding is. */
type FindingLevel = 'error' | 'warning' | 'hint' | 'information';

const LEVELS: readonly FindingLevel[] = [
  'error',
  'warning',
  'hint',
  'information',
];

/** A page a finding points to for more on the problem or its fix. */
export interface StoredLink {
  readonly url: string;
  readonly text: string;
}

/** One thing a check found, as stored and sent. */
export interface StoredFinding {
  readonly resource: string;
  readonly message: string;
  readonly level: FindingLevel;
  readonly snippet?: string;
  readonly language?: string;
  readonly line?: number;
  readonly column?: number;
  readonly links?: readonly StoredLink[];
}

/** One check's outcome, as stored. */
export interface StoredOutcome {
  readonly id: string;
  readonly status: OutcomeStatus;
  readonly reason?: string;
  readonly findings: readonly StoredFinding[];
}

/** One check's outcome as the API shows it: the stored outcome plus the check's name. */
export interface OutcomeResource extends StoredOutcome {
  readonly name: string;
}

/** A report with every outcome. */
export interface ReportResource extends ReportSummary {
  readonly outcomes: readonly OutcomeResource[];
}

/** The largest report body taken: every check with a few findings each fits easily. */
export const MAX_REPORT_BYTES = 1024 * 1024;

/** The most findings kept for one check; a page with thousands of the same fault says no more with all of them. */
export const MAX_FINDINGS = 50;

/** The longest piece of text kept from a finding. */
const MAX_TEXT = 2000;

/** A text field cut to {@link MAX_TEXT}, or undefined when absent or not text. */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT) : undefined;
}

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/** The most further-reading links kept for one finding. */
const MAX_LINKS = 5;

/** A finding's further-reading links: plain http(s) ones only, at most {@link MAX_LINKS}. */
function linksOf(value: unknown): StoredLink[] {
  const raws: unknown[] = Array.isArray(value) ? value : [];
  return raws
    .flatMap((raw) => {
      const object = JsonObject.safeParse(raw);
      if (!object.success) {
        return [];
      }
      const record = object.data;
      const url = textOf(record['url']);
      const text = textOf(record['text']);
      return url !== undefined && HTTP_URL.test(url)
        ? [{ url, text: text || url }]
        : [];
    })
    .slice(0, MAX_LINKS);
}

/** A whole number field, or undefined. */
function positionOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
}

/** A finding as stored, or undefined when it is not one. */
function findingOf(raw: unknown): StoredFinding | undefined {
  const object = JsonObject.safeParse(raw);
  if (!object.success) {
    return undefined;
  }
  const record = object.data;
  const message = textOf(record['message']);
  const resource = textOf(record['resource']);
  if (message === undefined || resource === undefined) {
    return undefined;
  }
  const level = LEVELS.find((name) => name === record['level']);
  if (level === undefined) {
    return undefined;
  }
  const snippet = textOf(record['snippet']);
  const language = textOf(record['language']);
  const line = positionOf(record['line']);
  const column = positionOf(record['column']);
  const links = linksOf(record['links']);
  return {
    resource,
    message,
    level,
    ...(snippet === undefined ? {} : { snippet }),
    ...(language === undefined ? {} : { language }),
    ...(line === undefined ? {} : { line }),
    ...(column === undefined ? {} : { column }),
    ...(links.length > 0 ? { links } : {}),
  };
}

/** One outcome as stored, or the reason it cannot be. */
function outcomeOf(
  raw: unknown,
  index: number,
  checks: CheckCatalogue,
): Parsed<StoredOutcome> {
  const where = `outcomes[${index}]`;
  const object = JsonObject.safeParse(raw);
  if (!object.success) {
    return { ok: false, errors: [`${where}: must be an object.`] };
  }
  const record = object.data;
  const id = record['id'];
  if (typeof id !== 'string' || !checks.has(id)) {
    return { ok: false, errors: [`${where}.id: not a check.`] };
  }
  const status = STATUSES.find((name) => name === record['status']);
  if (status === undefined) {
    return {
      ok: false,
      errors: [`${where}.status: must be one of ${STATUSES.join(', ')}.`],
    };
  }
  const rawFindings = record['findings'] ?? [];
  if (!Array.isArray(rawFindings)) {
    return { ok: false, errors: [`${where}.findings: must be a list.`] };
  }
  const findings = rawFindings
    .slice(0, MAX_FINDINGS)
    .map((finding) => findingOf(finding))
    .filter((f): f is StoredFinding => f !== undefined);
  const reason = textOf(record['reason']);
  return {
    ok: true,
    value: {
      id,
      status,
      ...(reason === undefined ? {} : { reason }),
      findings,
    },
  };
}

/** What `POST /api/domains/{id}/reports` takes, once checked. */
export interface ReportInput extends ReportCounts {
  readonly url: string;
  readonly outcomes: readonly StoredOutcome[];
}

/** A run as the API shows it: its outcomes in their sent form. */
export interface RunResource extends Omit<Run, 'outcomes'> {
  readonly outcomes: readonly OutcomeResource[];
}

/**
 * Reads and writes reports and runs on the wire: listing them, and taking in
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
  /** The reports of the previews of pull requests. */
  public readonly previews: PreviewReportRepository;
  readonly #checks: CheckCatalogue;
  readonly #limit: ManualRunLimit;
  readonly #domains: DomainAddressing;
  readonly #reports: ReportRepository;
  readonly #runs: RunRepository;

  /**
   * Make the service.
   *
   * @param ports - the checks a report may name, the manual-run limit and how domains are addressed
   * @param db - the database the reports and runs are stored in
   */
  public constructor(ports: ReportsPorts, db: Database) {
    this.#checks = ports.checks;
    this.#limit = ports.limit;
    this.#domains = ports.domains;
    this.records = new ReportRepository(db);
    this.runs = new RunRepository(db);
    this.history = new RunHistoryRepository(db);
    this.previews = new PreviewReportRepository(db);
    this.#reports = this.records;
    this.#runs = this.runs;
  }

  /**
   * Check a posted report: `url` (the address that was scanned, on the domain's
   * host) and `outcomes` (one per check, each check at most once). The counts are
   * worked out here from the statuses rather than taken from the client.
   */
  public parseReportInput(
    body: Readonly<Record<string, unknown>>,
    host: string,
  ): Parsed<ReportInput> {
    const rawUrl = body['url'];
    const parsed =
      typeof rawUrl === 'string' && URL.canParse(rawUrl)
        ? new URL(rawUrl)
        : null;
    const sameSite =
      parsed !== null &&
      (parsed.hostname === host || parsed.hostname.endsWith(`.${host}`));
    const urlErrors = ((): string[] => {
      if (typeof rawUrl !== 'string') {
        return ['url: required.'];
      }
      if (parsed === null) {
        return ['url: not a valid address.'];
      }
      return (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
        !sameSite
        ? [`url: must be an http or https address on ${host}.`]
        : [];
    })();
    const url = urlErrors.length === 0 ? parsed?.href : undefined;
    const rawOutcomes = body['outcomes'];
    const results = Array.isArray(rawOutcomes)
      ? rawOutcomes.map((raw, index) => outcomeOf(raw, index, this.#checks))
      : [];
    const firstIndexOf = (id: string): number =>
      results.findIndex((other) => other.ok && other.value.id === id);
    const outcomeErrors =
      Array.isArray(rawOutcomes) && rawOutcomes.length > 0
        ? results.flatMap((outcome, index) => {
            if (!outcome.ok) {
              return outcome.errors;
            }
            return firstIndexOf(outcome.value.id) < index
              ? [`outcomes[${index}].id: ${outcome.value.id} is listed twice.`]
              : [];
          })
        : ['outcomes: must be a list of at least one outcome.'];
    const outcomes = results.flatMap((outcome, index) =>
      outcome.ok && firstIndexOf(outcome.value.id) === index
        ? [outcome.value]
        : [],
    );
    const errors = [
      ...this.#domains.unknownFields(body, ['url', 'outcomes']),
      ...urlErrors,
      ...outcomeErrors,
    ];
    if (errors.length > 0 || url === undefined) {
      return { ok: false, errors: errors.slice(0, 20) };
    }
    const count = (status: OutcomeStatus) =>
      outcomes.filter((o) => o.status === status).length;
    return {
      ok: true,
      value: {
        url,
        outcomes,
        passed: count('passed'),
        warned: count('warned'),
        failed: count('failed'),
        skipped: count('skipped'),
      },
    };
  }

  /** A stored outcome read back, or undefined when the row holds something else. */
  private storedOutcomeOf(raw: unknown): StoredOutcome | undefined {
    const parsed = outcomeOf(raw, 0, this.#checks);
    return parsed.ok ? parsed.value : undefined;
  }

  /** The API's view of stored outcomes: each with its check's name; anything else in the list is dropped. */
  public outcomeResources(outcomes: readonly unknown[]): OutcomeResource[] {
    return outcomes.flatMap((outcome) => {
      const o = this.storedOutcomeOf(outcome);
      return o === undefined
        ? []
        : [{ ...o, name: this.#checks.nameOf(o.id) ?? o.id }];
    });
  }

  /** The API's view of a stored report: each outcome with its check's name. */
  public reportResource(report: Readonly<Report>): ReportResource {
    const { outcomes, ...summary } = report;
    return { ...summary, outcomes: this.outcomeResources(outcomes) };
  }

  /** Whether a path segment can be a report id (the ids are UUIDs). */
  public isReportId(raw: string): boolean {
    return UUID.test(raw);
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
    return { ...run, outcomes: this.outcomeResources(run.outcomes) };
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
    const input = this.parseReportInput(body, domain.host);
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
