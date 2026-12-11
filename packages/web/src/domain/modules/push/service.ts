/**
 * @packageDocumentation
 *
 * The Web Push subscriptions of the signed-in person: the key a browser
 * subscribes with, registering and forgetting the browser's subscription (a
 * subscription belongs to whoever registered it, and nobody else can see, test
 * or remove it), and sending a test notification to one.
 */

import { z } from 'zod';

import { ApiError } from '@/lib/api';
import { isPublicWebUrl } from '@/utils/url';
import { PushSubscriptionRepository } from './repository';
import type { DomainsService } from '@/domain/modules/domains';
import type { OwnedSubscription } from './repository';
import type { Database } from '@/domain/db';
import type { Clock } from '@/utils/clock';
import type { SubscriptionIds, WebPush } from '@/lib/push';

/** A subscription that passed the checks. */
export interface CheckedSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** What checking a subscription came to: the subscription, or what is wrong with it. */
export type SubscriptionCheck =
  | { readonly ok: true; readonly value: CheckedSubscription }
  | { readonly ok: false; readonly errors: readonly string[] };

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/** Registers, finds and tests the push subscriptions of a person. */
export class PushService {
  /** The stored subscriptions. */
  public readonly repository: PushSubscriptionRepository;
  readonly #repository: PushSubscriptionRepository;
  readonly #ids: SubscriptionIds;
  readonly #resources: DomainsService;
  readonly #notifier: WebPush | null;
  readonly #clock: Clock;

  /**
   * Make the service.
   *
   * @param db - the database the subscriptions are stored in
   * @param ids - makes the opaque ids a subscription is known by
   * @param resources - tells which fields of a body are unknown
   * @param notifier - makes the sender of notifications over the stored subscriptions, or null when this Worker has no VAPID keys
   * @param clock - where the time comes from
   * @param vapidPublicKey - the key a browser subscribes with
   */
  public constructor(
    db: Database,
    ids: SubscriptionIds,
    resources: DomainsService,
    notifier: (store: PushSubscriptionRepository) => WebPush | null,
    clock: Clock,
    public readonly vapidPublicKey: string | undefined,
  ) {
    this.repository = new PushSubscriptionRepository(db);
    this.#repository = this.repository;
    this.#ids = ids;
    this.#resources = resources;
    this.#notifier = notifier(this.repository);
    this.#clock = clock;
  }

  /**
   * Check a subscription as the browser's push service made it.
   *
   * @param body - the request body
   * @returns the subscription, or what is wrong with it
   */
  public check(body: Readonly<Record<string, unknown>>): SubscriptionCheck {
    const { endpoint, keys } = body;
    const parsedKeys = JsonObject.safeParse(keys);
    const { p256dh, auth } = parsedKeys.success ? parsedKeys.data : {};
    const errors = [
      ...this.#resources.unknownFields(body, ['endpoint', 'keys']),
      ...(typeof endpoint !== 'string' ||
      !endpoint.startsWith('https://') ||
      !isPublicWebUrl(endpoint)
        ? ['endpoint: must be a public https URL.']
        : []),
      ...(typeof p256dh !== 'string' || !p256dh
        ? ['keys.p256dh: required.']
        : []),
      ...(typeof auth !== 'string' || !auth ? ['keys.auth: required.'] : []),
    ];
    const complete =
      typeof endpoint === 'string' &&
      typeof p256dh === 'string' &&
      typeof auth === 'string';
    return errors.length > 0 || !complete
      ? { ok: false, errors }
      : { ok: true, value: { endpoint, p256dh, auth } };
  }

  /**
   * Keep a browser's subscription for the person; a browser that registers
   * again gets its subscription back, not a new one.
   *
   * @param uid - the signed-in person's id
   * @param subscription - the checked subscription
   * @returns its id, and whether the browser had registered it before
   */
  public async register(
    uid: number,
    subscription: Readonly<CheckedSubscription>,
  ): Promise<{ readonly id: string; readonly existed: boolean }> {
    const listed = await this.#repository.listForUser(uid);
    const existed = listed.some(
      (known) => known.endpoint === subscription.endpoint,
    );
    await this.#repository.upsert(
      { ...subscription, user_id: uid },
      this.#clock.nowIso(),
    );
    return { id: await this.#ids.idFor(subscription.endpoint), existed };
  }

  /**
   * The subscription an id names, if it is the person's.
   *
   * @param uid - the signed-in person's id
   * @param id - the id from the path
   * @returns the subscription
   * @throws {ApiError} a 404 when there is none of theirs with that id
   */
  public async own(
    uid: number,
    id: string | undefined,
  ): Promise<OwnedSubscription> {
    if (!id || !this.#ids.isValid(id)) {
      throw ApiError.notFound('push subscription');
    }
    const own = await this.#repository.listForUser(uid);
    const endpoint = await this.#ids.endpointFor(
      own.map((subscription) => subscription.endpoint),
      id,
    );
    const found = own.find(
      (subscription) => subscription.endpoint === endpoint,
    );
    if (!found) {
      throw ApiError.notFound('push subscription');
    }
    return found;
  }

  /**
   * Forget one of the person's subscriptions.
   *
   * @param uid - the signed-in person's id
   * @param id - the id from the path
   * @throws {ApiError} a 404 when there is none of theirs with that id
   */
  public async forget(uid: number, id: string | undefined): Promise<void> {
    const found = await this.own(uid, id);
    await this.#repository.remove(found.endpoint);
  }

  /**
   * Send a test notification to one of the person's subscriptions.
   *
   * @param uid - the signed-in person's id
   * @param id - the id from the path
   * @throws {ApiError} a 503 without VAPID keys, a 404 for a subscription that is not theirs or is gone, a 502 when the push service refuses
   */
  public async sendTest(uid: number, id: string | undefined): Promise<void> {
    if (this.#notifier === null) {
      throw new ApiError(
        503,
        '/problems/not-configured',
        'Notifications are not configured',
        'This Worker has no VAPID keys.',
      );
    }
    const found = await this.own(uid, id);
    const outcome = await this.#notifier.deliver(found, {
      title: 'Notifications are on',
      body: 'This is a test from Plumbline. You will hear about your sites here.',
      url: '/dashboard',
      tag: 'test',
    });
    if (outcome.pruned) {
      throw ApiError.notFound('push subscription');
    }
    if (!outcome.delivered) {
      throw new ApiError(
        502,
        '/problems/upstream-failure',
        'The push service refused the notification',
        'Try turning notifications off and on again.',
      );
    }
  }
}
