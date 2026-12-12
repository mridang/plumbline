/**
 * @packageDocumentation
 *
 * Comparing what runs found. A finding is the same one when its check and
 * message are the same, so the differ tells what a run added and what it fixed
 * against the run before. A pull request's preview is judged against the live
 * site it is a copy of, found by the `previews` mapping of `plumbline.yaml`,
 * the repository's only site, or the one site whose environment name matches,
 * so it fails its check only for the problems the change brought.
 *
 * The module owns no tables and imports no other module: matching environment
 * names comes in through a port. Other code imports it only through this
 * barrel; the composition root builds the instances the workflows are given.
 *
 * @example
 * ```ts
 * import { FindingDiffer, PreviewBaseline } from '@/domain/modules/findings';
 *
 * const changes = new FindingDiffer().diffFindings(before, after);
 * const host = new PreviewBaseline(globs).baselineHost({ environment, sites, mapping });
 * ```
 */

export { FindingDiffer, PreviewBaseline, RunFindings } from './service';
export type {
  Baseline,
  BaselineSite,
  Changes,
  CheckFindings,
  Comparison,
  RunFinding,
} from './model';
export type { EnvironmentMatcher } from './ports';
