/**
 * @packageDocumentation
 *
 * What a Cloudflare plan lets one Worker invocation do: how many sites a
 * deployment or a cron trigger may check, how many at once, and how often the
 * trigger fires. The plan comes from the `WORKERS_PLAN` setting; anything but
 * `paid` is the Free plan. The module owns no tables and needs nothing from
 * other modules; other code imports it only through this barrel and gets the
 * instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { limits } = services();
 * const plan = limits.readLimits(env);
 * const results = await limits.inBatches(sites, plan.concurrency, check);
 * ```
 */

export { PlanLimits } from './service';
export { FREE_LIMITS, PAID_LIMITS } from './model';
export type { Limits } from './model';
