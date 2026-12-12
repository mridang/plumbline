/**
 * @packageDocumentation
 *
 * The Web Push subscriptions of the signed-in person. A browser registers
 * its subscription once; the person can then send themselves a test
 * notification or forget the browser. A subscription belongs to whoever
 * registered it, and nobody else can see, test or remove it.
 *
 * Other code imports this module only through this barrel and gets the
 * instance from `services()`; no other module imports it. The check of
 * unknown request fields comes in through the `DomainNames` port, which
 * `src/domain/services.ts` fills in.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { push } = services();
 * const checked = push.check(body);
 * if (checked.ok) {
 *   await push.register(userId, checked.value);
 * }
 * ```
 */

export { PushService } from './service';
export type { DomainNames } from './ports';
