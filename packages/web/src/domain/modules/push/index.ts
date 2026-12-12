/**
 * @packageDocumentation
 *
 * The Web Push subscriptions of the signed-in person.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import { PushService } from '@/domain/modules/push';
 * ```
 */

export { PushService } from './service';
export type {
  OwnedSubscription,
  PushSubscriptionRepository,
} from './repository';
export type { DomainNames } from './ports';
