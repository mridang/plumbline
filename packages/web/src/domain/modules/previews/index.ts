/**
 * @packageDocumentation
 *
 * The reports behind the checks on pull requests. Each is stored under a
 * random id, which is the only way to find it, so the link in the check opens
 * the report without signing in and nobody else can list them; a report is
 * kept for 30 days and older ones are removed whenever a new one is saved. The
 * same commit of a preview is reported once, however many times its deployment
 * is reported.
 *
 * The module owns the `preview_reports` table and imports no other module.
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { previews } = services();
 * const id = await previews.savePreviewReport({ repo, sha, url, findings });
 * const report = await previews.getPreviewReport(id);
 * ```
 */

export { PreviewsService } from './service';
export { PreviewReportRepository } from './repository';
export { KEEP_DAYS } from './model';
export type { PreviewFinding, PreviewReportRow } from './model';
