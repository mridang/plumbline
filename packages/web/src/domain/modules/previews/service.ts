/**
 * @packageDocumentation
 *
 * The previews module's service: keeps the reports behind the checks on pull
 * requests and reads them back, through its repository.
 */

import type { PreviewReportRepository } from './repository';

/**
 * Keeps and reads the reports of preview deployments. Build it once per
 * database through `services()`.
 */
export class PreviewsService {
  /**
   * Make the service.
   *
   * @param reports - the repository the reports are kept in
   */
  public constructor(private readonly reports: PreviewReportRepository) {}

  /**
   * Keep a report and return its id; reports past their time are removed.
   *
   * @param args - the report, and the time it was made
   * @returns the id the report is kept under
   */
  public async savePreviewReport(
    ...args: Parameters<PreviewReportRepository['savePreviewReport']>
  ): ReturnType<PreviewReportRepository['savePreviewReport']> {
    return this.reports.savePreviewReport(...args);
  }

  /**
   * The id of the report already made for this commit of this preview, or
   * undefined.
   *
   * @param args - the repository, the commit and the preview's address
   * @returns the id, or undefined when none was made
   */
  public async reportOfCommit(
    ...args: Parameters<PreviewReportRepository['reportOfCommit']>
  ): ReturnType<PreviewReportRepository['reportOfCommit']> {
    return this.reports.reportOfCommit(...args);
  }

  /**
   * The report with this id, or undefined.
   *
   * @param args - the report's id
   * @returns the report, or undefined when no report has this id
   */
  public async getPreviewReport(
    ...args: Parameters<PreviewReportRepository['getPreviewReport']>
  ): ReturnType<PreviewReportRepository['getPreviewReport']> {
    return this.reports.getPreviewReport(...args);
  }
}
