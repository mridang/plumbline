/**
 * @packageDocumentation
 *
 * What the cron trigger works with: how long a site may go unchecked, the
 * settings it reads and the shapes of the queue and the job it leaves work in.
 */

import type { Queue } from '@/lib/core';

/** A site is due again after this long without a check, in milliseconds (the trigger looks every ten minutes). */
export const RECHECK_AFTER_MS = 6 * 60 * 60 * 1000;

/** The settings of the Worker the trigger reads. */
export interface TriggerEnv {
  /** The Cloudflare plan the Worker runs on; anything but `paid` means Free. */
  readonly WORKERS_PLAN?: string;
}

/** What a queue message says: which job to run. The job itself is in D1. */
export interface ScanMessage {
  /** The key the job is kept under. */
  readonly key: string;
  /** The job's sequence number, so a finished old job never removes a newer one. */
  readonly seq: number;
}

/** The queue the scan messages are sent to. */
export type ScanQueue = Queue<ScanMessage>;

/** The scheduled re-check of one site found through GitHub. */
export interface RecheckJob {
  /** Always `recheck`. */
  readonly kind: 'recheck';
  /** The person the site belongs to. */
  readonly userId: number;
  /** The site's host name. */
  readonly host: string;
  /** The repository it was found through. */
  readonly repo: string;
}
