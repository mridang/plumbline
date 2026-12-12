/**
 * @packageDocumentation
 *
 * The live dashboard's service: what a check began or found is stored as a
 * fact in the person's log, announced to their open dashboards through the
 * hub, and, when the change is worth it, pushed to their devices. Everyone who
 * can see the site is told, not only the person it belongs to. Telling is
 * best effort: a failure is logged and never fails the check.
 */

import { intl } from '@/utils/intl';
import { errorMessage, logWarn } from '@/utils/log';

import { LiveRepository } from './repository';
import type { Live, LiveSite, HubNotifier, Message } from './model';
import type { Counts, RepoAudience, SiteMarks, Subscriptions } from './ports';
import type { Database } from '@/lib/cloudflare';
import type { WebPush } from '@/lib/push';

/**
 * Run `work`, logging instead of throwing: the dashboard is told after the
 * facts are stored, so a failure to tell must never fail a check.
 *
 * @param event - the name the failure is logged under
 * @param work - what to run
 */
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

/**
 * Works out what a check's result is worth telling anyone: a site that breaks,
 * is fixed, stops answering, or whose number of problems changes. Pure, so the
 * words are easy to read in a test.
 */
export class ChangeNarrator {
  /**
   * The problems of a check: errors and warnings (hints are only advice).
   *
   * @param counts - what the check found
   * @returns how many problems that is
   */
  public problemsIn(counts: Readonly<Counts>): number {
    return counts.errors + counts.warnings;
  }

  /**
   * `1 problem` or `3 problems`.
   *
   * @param n - how many
   * @returns the count with its noun
   */
  private problems(n: number): string {
    return intl.countOf(n, 'problem');
  }

  /**
   * What to tell the person after a check.
   *
   * @param host - the site
   * @param before - what the previous check found, or null for a site never checked
   * @param after - what this check found, or null when the site did not answer
   * @returns the notification, or null when nothing changed that matters
   */
  public describeChange(
    host: string,
    before: Readonly<Counts> | null,
    after: Readonly<Counts> | null,
  ): Message | null {
    if (after === null) {
      return {
        title: `${host} did not answer`,
        body: 'The check could not reach the site.',
      };
    }
    if (before === null) {
      return after.errors > 0
        ? {
            title: `${host} is broken`,
            body: `The first check found ${this.problems(this.problemsIn(after))}, ${after.errors} of them errors.`,
          }
        : null;
    }
    if (before.errors === 0 && after.errors > 0) {
      return {
        title: `${host} is broken`,
        body: `Now ${this.problems(this.problemsIn(after))}, ${after.errors} of them errors (was ${this.problemsIn(before)}).`,
      };
    }
    if (before.errors > 0 && after.errors === 0) {
      return {
        title: `${host} is fixed`,
        body: `No errors any more; ${this.problems(this.problemsIn(after))} left (was ${this.problemsIn(before)}).`,
      };
    }
    if (this.problemsIn(before) !== this.problemsIn(after)) {
      return {
        title: `${host} changed`,
        body: `Now ${this.problems(this.problemsIn(after))} (was ${this.problemsIn(before)}).`,
      };
    }
    return null;
  }
}

/**
 * The real {@link Live}: stores each event for everyone who can see the site,
 * wakes their hubs so open dashboards show it, records the site's check state
 * and sends a push when the change is worth one.
 */
export class LiveService implements Live {
  /** The dashboard's facts. */
  public readonly repository: LiveRepository;
  readonly #live: LiveRepository;
  readonly #access: RepoAudience;
  readonly #marks: SiteMarks;
  readonly #subscriptions: Subscriptions;
  readonly #narrator = new ChangeNarrator();
  readonly #hub: HubNotifier | null;
  readonly #notifier: Pick<WebPush, 'deliver'> | null;

  /**
   * Make the service.
   *
   * @param db - the database the facts and the access are kept in
   * @param marks - where a site's check state is written
   * @param subscriptions - the people's push subscriptions
   * @param access - who can see which repository
   * @param hub - wakes a person's hub, when the Worker has the hub namespace
   * @param notifier - sends the pushes, when the VAPID keys are set
   */
  public constructor(
    db: Database,
    marks: SiteMarks,
    subscriptions: Subscriptions,
    access: RepoAudience,
    hub: HubNotifier | null,
    notifier: Pick<WebPush, 'deliver'> | null,
  ) {
    this.repository = new LiveRepository(db);
    this.#live = this.repository;
    this.#access = access;
    this.#marks = marks;
    this.#subscriptions = subscriptions;
    this.#hub = hub;
    this.#notifier = notifier;
  }

  /**
   * Everyone who sees the site: the person it belongs to, and whoever GitHub
   * lets see its repository (through the `access` port).
   *
   * @param userId - the person the site belongs to
   * @param site - the site
   * @returns their ids, without repeats
   */
  async #audience(userId: number, site: LiveSite): Promise<number[]> {
    return [
      ...new Set([
        userId,
        ...(site.repo ? await this.#access.peopleWithAccess(site.repo) : []),
      ]),
    ];
  }

  /**
   * Store `event` for each of them and wake their hubs so open dashboards show it.
   *
   * @param people - who is told
   * @param event - what happened
   * @param at - when it happened
   */
  async #publish(
    people: readonly number[],
    event: unknown,
    at: string,
  ): Promise<void> {
    await people.reduce(async (previous, person) => {
      await previous;
      await this.#live.appendEvent(person, event, at);
      await this.#hub?.notify(String(person));
    }, Promise.resolve());
  }

  /**
   * A check of the site began.
   *
   * @param userId - the person the site belongs to
   * @param site - the site
   * @param at - when it began
   */
  public async started(
    userId: number,
    site: LiveSite,
    at: string,
  ): Promise<void> {
    await quietly('live.started', async () => {
      await this.#marks.markChecking(userId, site.host, at);
      await this.#publish(
        await this.#audience(userId, site),
        { type: 'started', ...site, at },
        at,
      );
    });
  }

  /**
   * A check ended.
   *
   * @param userId - the person the site belongs to
   * @param site - the site
   * @param change - what the check found before and after, when it ended, and
   * whether it broke on our side (`after` is null when the site did not answer)
   */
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
      await quietly('live.failed', async () => {
        await this.#marks.markCheckFailed(userId, site.host);
        const people = await this.#audience(userId, site);
        await people.reduce(async (previous, person) => {
          await previous;
          await this.#hub?.notify(String(person));
        }, Promise.resolve());
      });
      return;
    }
    await quietly('live.finished', async () => {
      await this.#marks.markChecked(userId, site.host, {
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
        const people = await this.#audience(userId, site);
        await people.reduce(async (previous, person) => {
          await previous;
          const subscriptions = await this.#subscriptions.listForUser(person);
          await subscriptions.reduce(async (delivered, subscription) => {
            await delivered;
            await notifier.deliver(subscription, {
              ...message,
              tag: site.host,
              url: '/dashboard',
            });
          }, Promise.resolve());
        }, Promise.resolve());
      });
    }
  }
}
