/**
 * @packageDocumentation
 *
 * What the cron trigger does. Every few minutes it leaves a re-check of each
 * site found through GitHub that has not been checked for six hours with the
 * scan queue, so a problem that did not come from a deployment (a site that
 * went down, a page changed from outside the repository) is still noticed. It
 * also re-reads the GitHub installation that was read longest ago, so a
 * repository deleted or added while no webhook reached the app is still
 * noticed, and it has the queue send again the jobs that waited too long. It
 * scans nothing itself: it only queues work and returns.
 *
 * The module owns no tables and imports no other module: the due sites, the
 * installations, the queue and the plan's limits come in through ports. Other
 * code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * await services().trigger.scheduled({ WORKERS_PLAN: 'paid' });
 * ```
 */

export { TriggerService } from './service';
export type { TriggerEnv } from './model';
export type {
  DueSite,
  DueSites,
  Plan,
  ScanJobs,
  SiteSync,
  StaleInstallation,
} from './ports';
