/**
 * @packageDocumentation
 *
 * Lets a repository hook into what the app finds. When `plumbline.yaml` says
 * `dispatch: true`, each run of a site or preview sends a GitHub
 * `repository_dispatch` event that the repository's own workflows can listen
 * for: `plumbline.checked` after every run, and `plumbline.failed` as well
 * when the run found errors. The payload is small and fixed (GitHub allows
 * ten top-level properties): the environment, address, host, commit,
 * conclusion, the counts and the first few findings. Sending is best effort:
 * a repository that has not given the app write access to its contents just
 * does not get the event, and that is logged, never raised. It owns no table
 * and imports no other module: counting and wording the findings come in
 * through a port.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * await services().dispatching.dispatchRun(api, run);
 * ```
 */

export { RunDispatcher } from './service';
export { CHECKED_EVENT, FAILED_EVENT, MAX_DISPATCHED } from './model';
export type { DispatchRun } from './model';
export type { DispatchWords } from './ports';
