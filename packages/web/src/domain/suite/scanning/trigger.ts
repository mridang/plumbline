/**
 * @packageDocumentation
 *
 * The cron trigger's work. It re-checks the sites found through GitHub that have
 * not been checked for six hours, so a problem that did not come from a
 * deployment (a site that went down, a page changed from outside the
 * repository) is still noticed, and it re-reads the GitHub installation read
 * longest ago, so a repository deleted or added while no webhook reached us is
 * still noticed. It does not scan anything itself: it leaves a re-check of each
 * due site (the ones checked longest ago first) with the scan queue
 * (`domain/suite/queue.ts`), which runs them in scanner containers of their
 * own, and sends again the jobs that have waited too long. A run that failed,
 * because the scanner was busy or restarting, does not count as a check, so the
 * site stays due. A repository whose checks a person turned off is never
 * re-checked.
 */

import { sink } from '@/utils/log';

import { FREE_LIMITS } from './limits';
import type { PlanLimits } from './limits';
import type { GithubRepository, GithubService } from '@/domain/modules/github';
import type { ScanQueue, ScanQueueService } from './queue';

/** Sites checked by one trigger on the Free plan. */
export const SCHEDULED_BATCH = FREE_LIMITS.scheduledBatch;

/** A site is due again after this long without a check, in milliseconds (the trigger looks every ten minutes). */
export const RECHECK_AFTER_MS = 6 * 60 * 60 * 1000;

/** A site found through GitHub, with the person it belongs to. */
export interface DueSite {
  readonly user_id: number;
  readonly host: string;
  readonly repo: string | null;
}

/** Finds the sites that are due for a check. */
export interface DueSites {
  /**
   * The sites last checked before `cutoff` or never, the longest-waiting first.
   *
   * @param cutoff - sites last checked before this time are due
   * @param limit - the most sites to return
   * @returns the due sites
   */
  of(cutoff: string, limit: number): Promise<DueSite[]>;
}

/** The settings of the Worker the trigger reads. */
export interface TriggerEnv {
  readonly WORKERS_PLAN?: string;
}

/** Does what the cron trigger is for: re-checks due sites and re-reads stale installations. */
export class ScheduledTrigger {
  readonly #suite: DueSites;
  readonly #github: GithubRepository;
  readonly #githubReader: Pick<GithubService, 'syncAsApp'>;
  readonly #queue: ScanQueueService;
  readonly #limits: PlanLimits;
  readonly #githubApi: Pick<GithubService, 'config'>;
  readonly #sender: ScanQueue | undefined;

  /**
   * Make the trigger.
   *
   * @param suite - finds the sites that are due
   * @param github - the installations
   * @param githubReader - reads an installation
   * @param queue - the scan queue
   * @param limits - what the plan allows
   * @param githubApi - the GitHub client, whose settings say whether GitHub is set up
   * @param sender - the queue's producer, or undefined where the Worker has no queue
   */
  public constructor(
    suite: DueSites,
    github: GithubRepository,
    githubReader: Pick<GithubService, 'syncAsApp'>,
    queue: ScanQueueService,
    limits: PlanLimits,
    githubApi: Pick<GithubService, 'config'>,
    sender: ScanQueue | undefined,
  ) {
    this.#sender = sender;
    this.#suite = suite;
    this.#github = github;
    this.#githubReader = githubReader;
    this.#queue = queue;
    this.#limits = limits;
    this.#githubApi = githubApi;
  }

  /**
   * Leave a re-check of each due site with the scan queue, which runs them in
   * their own containers. Returns how many were sent: a site that is due and
   * already waiting is not sent again.
   *
   * @param queue - the queue binding
   * @param options - the batch size and the clock
   * @returns how many were sent
   */
  public async enqueueDueSites(
    queue: ScanQueue | undefined,
    options: Readonly<{ batch?: number; now?: () => Date }> = {},
  ): Promise<number> {
    const now = options.now ?? (() => new Date());
    const due = await this.#suite.of(
      new Date(now().getTime() - RECHECK_AFTER_MS).toISOString(),
      options.batch ?? SCHEDULED_BATCH,
    );
    return due.reduce(async (sentSoFar, site) => {
      const sent = await sentSoFar;
      try {
        const queued = await this.#queue.enqueueScan(
          queue,
          {
            kind: 'recheck',
            userId: site.user_id,
            host: site.host,
            repo: site.repo ?? '',
          },
          now(),
        );
        return sent + (queued ? 1 : 0);
      } catch (error) {
        sink.error('re-check not queued', site.host, error);
        return sent;
      }
    }, Promise.resolve(0));
  }

  /**
   * Read the installation read longest ago, if that was over six hours back, so a
   * repository deleted, renamed or moved while no webhook reached us still leaves
   * the dashboard, and one added or changed is still found. One installation per
   * trigger keeps the work small; the trigger fires often enough to reach all.
   *
   * @param sync - reads one installation
   * @param now - the clock
   */
  public async resyncStaleInstallation(
    sync: (userId: number, installationId: number) => Promise<void>,
    now: () => Date = () => new Date(),
  ): Promise<void> {
    const stale = await this.#github.staleInstallation(
      new Date(now().getTime() - RECHECK_AFTER_MS).toISOString(),
    );
    if (stale) {
      try {
        await sync(stale.user_id, stale.installation_id);
      } catch (error) {
        sink.error('github resync failed', stale.installation_id, error);
        // A read that failed counts as an attempt: left as it was, the same
        // installation would be the oldest again at every trigger and keep every
        // other one from being reached.
        await this.#github.touchInstallation(
          stale.installation_id,
          now().toISOString(),
        );
      }
    }
  }

  /**
   * The Worker's `scheduled` handler. It only queues work, so it returns at once.
   *
   * @param env - the Worker's settings
   */
  public async scheduled(env: Readonly<TriggerEnv>): Promise<void> {
    if (this.#githubApi.config) {
      await this.resyncStaleInstallation(async (userId, installationId) => {
        await this.#githubReader.syncAsApp(userId, installationId);
      });
    }
    const queue = this.#sender;
    await this.enqueueDueSites(queue, {
      batch: this.#limits.readLimits(env).scheduledBatch,
    });
    // Jobs whose messages were lost or dead-lettered are sent again.

    if (queue) {
      await this.#queue.sweepPending(queue);
    }
  }
}
