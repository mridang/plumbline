/**
 * @packageDocumentation
 *
 * Lets a repository hook into what the app finds. When `plumbline.yaml` says
 * `dispatch: true`, each run of a site or preview sends a GitHub
 * `repository_dispatch` event that the repository's own workflows can listen
 * for (`on: repository_dispatch: types: [plumbline.checked]`):
 *
 * - `plumbline.checked` after every run, and
 * - `plumbline.failed` as well when the run found errors.
 *
 * The payload is small and fixed (GitHub allows ten top-level properties and
 * 65,535 characters): the environment, address, host, commit, conclusion, the
 * counts, and the first few findings. Sending is best effort: a repository
 * that has not given the app write access to its contents just does not get
 * the event, and that is logged, never raised.
 */

import { sink } from '@/utils/log';
import { GitHubError } from '@/lib/github';
import type { GitHubClient } from '@/lib/github';
import type { Environment } from '@/domain/modules/config';
import type { RunReportWriter } from './report-writer';
import type { StoredFinding } from '../findings/diff';

/** The most findings carried in an event. */
export const MAX_DISPATCHED = 10;

/** The event sent after every run. */
export const CHECKED_EVENT = 'plumbline.checked';

/** The event sent as well when a run found errors. */
export const FAILED_EVENT = 'plumbline.failed';

/** What a run reports to the repository's workflows. */
export interface DispatchRun {
  readonly repo: string;
  readonly environment: Environment;
  readonly url: string;
  readonly sha: string | null;
  readonly findings: readonly StoredFinding[];
}

/** Sends the events of a run to the repository's workflows. */
export class RunDispatcher {
  readonly #report: RunReportWriter;

  /**
   * Make the dispatcher.
   *
   * @param report - counts and words findings
   */
  public constructor(report: RunReportWriter) {
    this.#report = report;
  }

  /**
   * The `client_payload` of an event: at most ten properties, all plain data.
   *
   * @param run - the run
   * @returns the payload
   */
  public payloadOf(run: Readonly<DispatchRun>) {
    const { errors, warnings, hints } = this.#report.countsOf(run.findings);
    return {
      version: 1,
      environment: run.environment,
      url: run.url,
      host: new URL(run.url).host,
      sha: run.sha,
      conclusion: this.#report.conclusionOf(run.findings),
      errors,
      warnings,
      hints,
      findings: run.findings.slice(0, MAX_DISPATCHED).map((found) => ({
        id: found.id,
        severity: found.severity,
        message: this.#report.safeText(found.message),
      })),
    };
  }

  /**
   * The events to send for a run, in order.
   *
   * @param run - the run
   * @returns the event names
   */
  public eventsFor(run: Readonly<DispatchRun>): string[] {
    return this.#report.countsOf(run.findings).errors > 0
      ? [CHECKED_EVENT, FAILED_EVENT]
      : [CHECKED_EVENT];
  }

  /**
   * Sends the events of a run; a failure is logged and goes no further.
   *
   * @param api - the GitHub client
   * @param run - the run
   */
  public async dispatchRun(
    api: GitHubClient,
    run: Readonly<DispatchRun>,
  ): Promise<void> {
    const payload = this.payloadOf(run);
    // eslint-disable-next-line functional/no-loop-statements -- events go out in order, and the first failure stops the rest
    for (const event of this.eventsFor(run)) {
      try {
        await api.dispatchEvent(run.repo, event, payload);
      } catch (error) {
        const hint =
          error instanceof GitHubError &&
          (error.status === 403 || error.status === 404)
            ? ' (the app needs the Contents permission set to read and write)'
            : '';
        sink.error(`dispatch failed for ${run.repo}${hint}`, event, error);
        return;
      }
    }
  }
}
