/**
 * @packageDocumentation
 *
 * Reporting a preview as a check run on its commit. A preview that was checked
 * gets a finished check run with the findings and a link to the full report;
 * a preview that could not be reached gets a neutral one that says why nothing
 * was checked. The module owns no table and imports no other module: the words
 * of a check run come in through a port that the composition root satisfies.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { CheckRunPublisher } from '@/domain/modules/checkruns';
 *
 * const checks = new CheckRunPublisher(wording);
 * await checks.publishCheckRun(api, previewReport);
 * await checks.publishUnreachable(api, repo, sha, url);
 * ```
 */

export { CheckRunPublisher } from './service';
