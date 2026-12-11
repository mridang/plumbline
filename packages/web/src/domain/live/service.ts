/**
 * @packageDocumentation
 *
 * Tells the people who see a site what its checks are doing, as it happens: a
 * check began, a check ended, and (when something changed that matters) a push
 * notification. They are the person the site belongs to and everyone who can see
 * its repository on GitHub.
 * Everything here is best effort: a hub or a push service that cannot be
 * reached is logged and never fails the check it reports on.
 */

import { errorMessage, logWarn } from '@/utils/log';
import { DurableObjectChannel } from '@/lib/cloudflare';
import { Broadcaster } from './hub/broadcaster';
import { ChangeNarrator } from './change-narrator';
import { AccessRepository } from './repositories/access';
import { LiveRepository } from './repositories/events';
import type { HubNamespace } from './hub/broadcaster';
import type { Counts } from './repositories/events';
import type { Database } from '@/domain/db';
import type { PushSubscriptionRepository } from '@/domain/push';
import type { WebPush } from '@/lib/push';

/** A site as the dashboard names it. */
export interface LiveSite {
  readonly host: string;
  readonly repo: string | null;
}

/** What the checks report to; the real one tells the dashboard and subscribers. */
export interface Live {
  /** A check of the site began. */
  started(userId: number, site: LiveSite, at: string): Promise<void>;
  /** A check ended: `after` is null when the site did not answer. */
  finished(
    userId: number,
    site: LiveSite,
    change: Readonly<{
      before: Counts | null;
      after: Counts | null;
      at: string;
      /** The check broke on our side: say nothing about the site and send no push. */
      failed?: boolean;
    }>,
  ): Promise<void>;
}

/** Wakes a person's hub after facts were recorded. */
export interface HubNotifier {
  /** Tell the person's hub that its log grew. */
  notify(userId: string): Promise<void>;
}

/** Run `work`, logging instead of throwing. */
async function quietly(
  event: string,
  work: () => Promise<void>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    logWarn({ event, error: errorMessage(error) });
  }
}

/** The real {@link Live}: stores the event, wakes the person's hub, sends the push. */
export class LiveService implements Live {
  /** The dashboard's facts. */
  public readonly repository: LiveRepository;
  /** Who can see which repository. */
  public readonly access: AccessRepository;
  readonly #live: LiveRepository;
  readonly #access: AccessRepository;
  readonly #subscriptions: PushSubscriptionRepository;
  readonly #narrator = new ChangeNarrator();
  readonly #hub: HubNotifier | null;
  readonly #notifier: Pick<WebPush, 'deliver'> | null;

  /**
   * Make the service.
   *
   * @param db - the database the facts and the access are kept in
   * @param subscriptions - the people's push subscriptions
   * @param hubs - the Durable Object hubs to wake, when there is a hub namespace
   * @param notifier - sends the pushes, when the VAPID keys are set
   */
  public constructor(
    db: Database,
    subscriptions: PushSubscriptionRepository,
    hubs: HubNamespace | null,
    notifier: Pick<WebPush, 'deliver'> | null,
  ) {
    this.repository = new LiveRepository(db);
    this.access = new AccessRepository(db);
    this.#live = this.repository;
    this.#access = this.access;
    this.#subscriptions = subscriptions;
    this.#hub = hubs
      ? new Broadcaster(
          new DurableObjectChannel(
            hubs,
            (userId: string) => userId,
            async (hub, userId) => {
              await hub.notify(userId);
            },
          ),
        )
      : null;
    this.#notifier = notifier;
  }

  /**
   * Everyone who sees the site: the person it belongs to, and whoever GitHub
   * lets see its repository (see `repositories/access.ts`).
   */
  async #audience(userId: number, site: LiveSite): Promise<number[]> {
    return [
      ...new Set([
        userId,
        ...(site.repo ? await this.#access.peopleWithAccess(site.repo) : []),
      ]),
    ];
  }

  /** Store `event` for each of them and wake their hubs so open dashboards show it. */
  async #publish(
    people: readonly number[],
    event: unknown,
    at: string,
  ): Promise<void> {
    // eslint-disable-next-line functional/no-loop-statements -- each person's event is stored and their hub woken in turn, so the order is kept
    for (const person of people) {
      await this.#live.appendEvent(person, event, at);
      await this.#hub?.notify(String(person));
    }
  }

  /** A check of the site began. */
  public async started(
    userId: number,
    site: LiveSite,
    at: string,
  ): Promise<void> {
    await quietly('live.started', async () => {
      await this.#live.markChecking(userId, site.host, at);
      await this.#publish(
        await this.#audience(userId, site),
        { type: 'started', ...site, at },
        at,
      );
    });
  }

  /** A check ended: `after` is null when the site did not answer. */
  public async finished(
    userId: number,
    site: LiveSite,
    {
      before,
      after,
      at,
      failed,
    }: Readonly<{
      before: Counts | null;
      after: Counts | null;
      at: string;
      failed?: boolean;
    }>,
  ): Promise<void> {
    if (failed) {
      // The scanner broke, which says nothing about the site: stop showing
      // it as running, keep what was known, and send no push.
      await quietly('live.failed', async () => {
        await this.#live.markCheckFailed(userId, site.host);
        // eslint-disable-next-line functional/no-loop-statements -- hubs are woken one after another
        for (const person of await this.#audience(userId, site)) {
          await this.#hub?.notify(String(person));
        }
      });
      return;
    }
    await quietly('live.finished', async () => {
      await this.#live.markChecked(userId, site.host, {
        counts: after,
        at,
      });
      await this.#publish(
        await this.#audience(userId, site),
        {
          type: 'finished',
          ...site,
          reachable: after !== null,
          ...after,
          at,
        },
        at,
      );
    });
    const message = this.#narrator.describeChange(site.host, before, after);
    const notifier = this.#notifier;
    if (message && notifier) {
      await quietly('live.push', async () => {
        // eslint-disable-next-line functional/no-loop-statements -- pushes go out one person at a time, in order
        for (const person of await this.#audience(userId, site)) {
          // eslint-disable-next-line functional/no-loop-statements -- pushes go out one subscription at a time, in order
          for (const subscription of await this.#subscriptions.listForUser(
            person,
          )) {
            await notifier.deliver(subscription, {
              ...message,
              tag: site.host,
              url: '/dashboard',
            });
          }
        }
      });
    }
  }
}
