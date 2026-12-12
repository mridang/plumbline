/**
 * @packageDocumentation
 *
 * Taking in a report a browser posted once a scan ran, and showing stored
 * outcomes with the name of their check. The browser runs the checks, so the
 * server cannot vouch for what a report says; it only makes sure the report is
 * well formed, names real checks and is of a sane size.
 */

import { OutcomeReader, UUID } from './model';
import type { OutcomeResource, OutcomeStatus, ReportInput } from './model';
import type { BodyFields, CheckCatalogue, Parsed } from './ports';

/** The reader of the outcomes of a report, shared by every intake. */
const outcomeReader = new OutcomeReader();

/** Checks posted reports and names the outcomes of stored ones. */
export class ReportIntake {
  readonly #checks: CheckCatalogue;
  readonly #fields: BodyFields;
  readonly #reader = outcomeReader;

  /**
   * Make the intake.
   *
   * @param checks - the checks a report may name
   * @param fields - checks a body for fields nobody asked for
   */
  public constructor(checks: CheckCatalogue, fields: BodyFields) {
    this.#checks = checks;
    this.#fields = fields;
  }

  /**
   * Check a posted report: `url` (the address that was scanned, on the domain's
   * host) and `outcomes` (one per check, each check at most once). The counts are
   * worked out here from the statuses rather than taken from the client.
   *
   * @param body - the posted body
   * @param host - the domain's host, which the address must be on
   * @returns the report as it is kept, or what is wrong with the body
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
      ? rawOutcomes.map((raw, index) =>
          this.#reader.outcomeOf(raw, index, this.#checks),
        )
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
      ...this.#fields.unknownFields(body, ['url', 'outcomes']),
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

  /**
   * The API's view of stored outcomes: each with its check's name; anything else in the list is dropped.
   *
   * @param outcomes - the outcomes as read back from storage
   * @returns the ones that are outcomes, each with its check's name
   */
  public outcomeResources(outcomes: readonly unknown[]): OutcomeResource[] {
    return outcomes.flatMap((outcome) => {
      const parsed = this.#reader.outcomeOf(outcome, 0, this.#checks);
      return parsed.ok
        ? [
            {
              ...parsed.value,
              name: this.#checks.nameOf(parsed.value.id) ?? parsed.value.id,
            },
          ]
        : [];
    });
  }

  /**
   * Whether a path segment can be a report id (the ids are UUIDs).
   *
   * @param raw - the text from the path
   * @returns whether it can be one
   */
  public isReportId(raw: string): boolean {
    return UUID.test(raw);
  }
}
