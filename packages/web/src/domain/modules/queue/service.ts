/**
 * @packageDocumentation
 *
 * The queue module's service: the table of waiting scans, the queue that
 * carries their messages, the cron trigger that fills it, and what a Worker
 * invocation may do on its plan.
 */

import { PlanLimits } from './limits';
import { PendingScanRepository } from './repository';
import { ScanQueueService } from './scan-queue';
import { ScheduledTrigger } from './trigger';
import type { Database } from '@/lib/cloudflare';
import type { ScanQueue } from './model';
import type { DueSites, JobScanner, SiteSync } from './ports';

/** What the queue module is built from. */
export interface QueueDependencies {
  /** The database the waiting scans are kept in. */
  readonly db: Database;
  /** Finds the sites that are due for a check. */
  readonly dueSites: DueSites;
  /** The GitHub installations the cron trigger keeps current. */
  readonly installations: SiteSync;
  /** Names the jobs and runs them in a scanner Durable Object. */
  readonly scanner: JobScanner;
  /** The queue scan messages are sent to, or undefined where the Worker has none. */
  readonly sender: ScanQueue | undefined;
}

/** The scans that wait to be run, and what feeds and drains them. */
export class QueueService {
  /** The scans waiting to be run. */
  public readonly pending: PendingScanRepository;
  /** What one Worker invocation may do, by plan. */
  public readonly limits: PlanLimits;
  /** Leaves jobs and runs the ones the queue hands out. */
  public readonly scans: ScanQueueService;
  /** Does what the cron trigger is for. */
  public readonly trigger: ScheduledTrigger;

  /**
   * Make the service.
   *
   * @param deps - what it is built from
   */
  public constructor(deps: QueueDependencies) {
    this.pending = new PendingScanRepository(deps.db);
    this.limits = new PlanLimits();
    this.scans = new ScanQueueService(this.pending, deps.scanner);
    this.trigger = new ScheduledTrigger(
      deps.dueSites,
      deps.installations,
      this.scans,
      this.limits,
      deps.sender,
    );
  }
}
