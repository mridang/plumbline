/**
 * @packageDocumentation
 *
 * What a posted report is made of and how it is read: the outcome of each check
 * with its findings, the limits on their size, and the reader that cuts and
 * drops what a browser sent that is too long or not valid. The browser runs the
 * checks, so nothing here vouches for what it says.
 */

import { z } from 'zod';

import type { CheckCatalogue, Parsed } from './ports';

/** How many checks ended each way. */
export interface OutcomeCounts {
  readonly passed: number;
  readonly warned: number;
  readonly failed: number;
  readonly skipped: number;
}

/** An http or https address. */
const HTTP_URL = /^https?:\/\//u;

/** A UUID in its lower-case text form. */
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** How one check ended. */
export type OutcomeStatus = 'failed' | 'warned' | 'passed' | 'skipped';

/** Every way a check can end, in the order the messages list them. */
export const STATUSES: readonly OutcomeStatus[] = [
  'failed',
  'warned',
  'passed',
  'skipped',
];

/** How serious a finding is. */
export type FindingLevel = 'error' | 'warning' | 'hint' | 'information';

/** Every severity a finding can have. */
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

/** The largest report body taken: every check with a few findings each fits easily. */
export const MAX_REPORT_BYTES = 1024 * 1024;

/** The most findings kept for one check; a page with thousands of the same fault says no more with all of them. */
export const MAX_FINDINGS = 50;

/** The longest piece of text kept from a finding. */
const MAX_TEXT = 2000;

/** What `POST /api/domains/{id}/reports` takes, once checked. */
export interface ReportInput extends OutcomeCounts {
  readonly url: string;
  readonly outcomes: readonly StoredOutcome[];
}

/**
 * A text field cut to {@link MAX_TEXT}.
 *
 * @param value - the field
 * @returns the text, or undefined when absent or not text
 */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT) : undefined;
}

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/** The most further-reading links kept for one finding. */
const MAX_LINKS = 5;

/**
 * A finding's further-reading links: plain http(s) ones only, at most {@link MAX_LINKS}.
 *
 * @param value - the `links` field
 * @returns the links kept
 */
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

/**
 * A whole number field.
 *
 * @param value - the field
 * @returns the number, or undefined when it is not a whole number
 */
function positionOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
}

/** Reads the findings and outcomes of a posted report, cutting what is too long and dropping what is not valid. */
export class OutcomeReader {
  /**
   * A finding as stored.
   *
   * @param raw - what the report held
   * @returns the finding, or undefined when it is not one
   */
  public findingOf(raw: unknown): StoredFinding | undefined {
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

  /**
   * One outcome as stored.
   *
   * @param raw - what the report held
   * @param index - the outcome's place in the list, for the problem sentences
   * @param checks - tells which ids are checks
   * @returns the outcome, or the reasons it cannot be
   */
  public outcomeOf(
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
      .map((finding) => this.findingOf(finding))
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
}
