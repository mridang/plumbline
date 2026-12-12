/**
 * @packageDocumentation
 *
 * Turning what a scan came to into the run that is stored and reported. The
 * scanner container runs every check of the catalogue; each check that ran
 * becomes a result named by its id, which is the id a rule in `plumbline.yaml`
 * uses, and a check it could not run is listed as skipped so its earlier
 * findings still stand. A scan where every check was skipped is refused, so it
 * never reads as a clean site.
 *
 * The module owns no tables and imports no other module: checking a scan's
 * outcomes the way a posted report is checked comes in through a port. Other
 * code imports it only through this barrel; the composition root builds the
 * instances the workflows are given.
 *
 * @example
 * ```ts
 * import { CheckResults, SuiteRunBuilder } from '@/domain/modules/outcomes';
 *
 * const builder = new SuiteRunBuilder(intake, new CheckResults());
 * const run = await builder.suiteRunOf(scan);
 * ```
 */

export { CheckResults, SuiteRunBuilder } from './service';
export type {
  CheckResult,
  CheckStatus,
  Finding,
  RunCounts,
  ScannedOutcome,
  ScannedResult,
  SuiteRun,
} from './model';
export type { ReportReader } from './ports';
