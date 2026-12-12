/**
 * @packageDocumentation
 *
 * The limits on scanning. A page may be scanned once every five minutes by
 * anyone, because a scan sends a few hundred requests to the site and a page
 * does not change that fast; a scan's ticket may start its run once; and a
 * person may run a site's checks by hand once every five minutes. The
 * counters are the shared fixed-window ones in the database, and a counter
 * that cannot be reached lets the scan through and logs the fault.
 *
 * The module needs nothing from other modules. Other code imports it only
 * through this barrel and gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const decision = await services().cooldown.claimScan('https://example.com/');
 * if (!decision.allowed) {
 *   console.log(services().cooldown.cooldownMessage('https://example.com/', decision.retryAfterSeconds));
 * }
 * ```
 */

export { CooldownService, ManualRunLimit } from './service';
export { MANUAL_RUN_INTERVAL_SECONDS } from './model';
