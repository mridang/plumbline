/**
 * @packageDocumentation
 *
 * Reporting a preview as a check run on the commit it was built from, which
 * GitHub shows on the pull request. A check run either carries the findings of
 * a run, with a link to the report, or explains that the preview could not be
 * reached, so that the missing check is not a mystery.
 *
 * @example
 * ```ts
 * const checks = new CheckRunPublisher(wording);
 * await checks.publishCheckRun(api, previewReport);
 * ```
 */

import { CHECK_NAME } from './model';
import type { GitHubClient } from '@/lib/github';
import type { PreviewReport } from './model';
import type { CheckRunWords } from './ports';

/** Puts the check run of a preview on its commit. */
export class CheckRunPublisher {
  readonly #words: CheckRunWords;

  /**
   * Make the publisher.
   *
   * @param words - how a check run ends and what it shows
   */
  public constructor(words: CheckRunWords) {
    this.#words = words;
  }

  /**
   * Reports a run of a preview as a finished check on the commit it was built from.
   *
   * @param api - the installation's client
   * @param report - the run, with the findings and the report's address
   */
  public async publishCheckRun(
    api: GitHubClient,
    report: Readonly<PreviewReport>,
  ): Promise<void> {
    await api.createCheckRun(report.repo, {
      name: CHECK_NAME,
      head_sha: report.sha,
      conclusion: this.#words.conclusionOfReport(report),
      details_url: report.reportUrl ?? report.url,
      ...(report.reportId ? { external_id: report.reportId } : {}),
      output: this.#words.checkRunOutput(report),
    });
  }

  /**
   * Reports that a preview could not be reached, so the missing check is explained.
   *
   * @param api - the installation's client
   * @param repo - the repository of the preview
   * @param sha - the commit the preview was built from
   * @param url - the address that could not be reached
   */
  public async publishUnreachable(
    api: GitHubClient,
    repo: string,
    sha: string,
    url: string,
  ): Promise<void> {
    await api.createCheckRun(repo, {
      name: CHECK_NAME,
      head_sha: sha,
      conclusion: 'neutral',
      details_url: url,
      output: {
        title: 'The preview could not be reached',
        summary: `Plumbline could not fetch ${url}, so nothing was checked. A preview that is protected by a login cannot be checked.`,
      },
    });
  }
}
