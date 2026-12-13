/**
 * @packageDocumentation
 *
 * What goes through the scan queue: the jobs, the messages that name them and
 * the scanner namespace they are run in, the names and timings the queue runs
 * by, and the one failure it raises itself.
 */

import { z } from 'zod';
import type { Queue } from '@/lib/core';

/** The part of the container's Durable Object namespace the server side uses. */
export interface ScannerNamespace {
  /**
   * The id of the scanner object called `name`.
   *
   * @param name - the object's name, one per job
   * @returns the object's id
   */
  idFromName(name: string): DurableObjectId | string;
  /**
   * The scanner object with this id.
   *
   * @param id - the id from {@link ScannerNamespace.idFromName}
   * @returns the object, as far as sending it a request goes
   */
  get(id: DurableObjectId | string): {
    fetch(request: Request): Promise<Response>;
  };
}

/** A successful deployment worth checking. */
export interface Deployment {
  /** The live site, or a preview of a branch or pull request. */
  readonly environment: 'production' | 'preview';
  /** The name of the deployment environment as GitHub has it (`production`, `prd_foo`, `Preview`). */
  readonly name: string;
  readonly repo: string;
  readonly sha: string | null;
  /** The address the deployment says it can be reached at, when it says. */
  readonly url: string | null;
}

/** What a deployment leaves for a scanner Durable Object to finish. */
export interface SuiteJob {
  readonly installationId: number;
  readonly userId: number;
  readonly deployed: Deployment;
  /** The app's public origin, for the link in a check to its report. */
  readonly appUrl?: string;
  /** Check even a commit that was checked before (the rules changed). */
  readonly force?: boolean;
}

/** One unit of work for the scan queue. */
export type ScanJob =
  | ({ readonly kind: 'deployment' } & SuiteJob)
  | {
      /** The scheduled re-check of one site found through GitHub. */
      readonly kind: 'recheck';
      readonly userId: number;
      readonly host: string;
      readonly repo: string;
    };

/** The schema of a deployment, as a job stores it. */
const DeploymentSchema: z.ZodType<Deployment> = z.object({
  environment: z.enum(['production', 'preview']),
  name: z.string(),
  repo: z.string(),
  sha: z.string().nullable(),
  url: z.string().nullable(),
});

/**
 * The schema of a job as the queue stores it: a JSON text is read through it,
 * so a job that does not have the shape of a `ScanJob` is refused, not cast.
 */
export const ScanJobSchema: z.ZodType<ScanJob> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('deployment'),
    installationId: z.number(),
    userId: z.number(),
    deployed: DeploymentSchema,
    appUrl: z.string().optional(),
    force: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('recheck'),
    userId: z.number(),
    host: z.string(),
    repo: z.string(),
  }),
]);

/** What a message says: which job to run. The job itself is in D1. */
export interface ScanMessage {
  readonly key: string;
  readonly seq: number;
}

/** The queue the producers send scan messages to: the platform's queue, behind the core interface. */
export type ScanQueue = Queue<ScanMessage>;

/** The queue the scans go through; create it with `wrangler queues create`. */
export const SCAN_QUEUE_NAME = 'plumbline-scans';

/** Where a message goes after its last retry; it is logged there (see {@link QueueService.handle}). */
export const SCAN_DEAD_LETTER_NAME = 'plumbline-scans-dlq';

/** How long a consumer may hold a job before another may take it: longer than a consumer invocation lives (15 minutes). */
export const LEASE_MS = 20 * 60 * 1000;

/** A job that has waited this long has lost its message and is sent again. */
export const STALE_MS = 60 * 60 * 1000;

/** The most jobs the sweep sends again in one go. */
export const SWEEP_LIMIT = 50;

/** What a consumer needs; the real one is given by {@link QueueService.handle}. */
export interface ConsumerDeps {
  /** Runs a job in the scanner Durable Object called `name`; throws when it fails. */
  readonly run: (name: string, job: ScanJob) => Promise<void>;
  /** Where the time comes from; the real clock when absent. */
  readonly now?: () => Date;
}

/** The scanner could not be reached, or the site could not be scanned. */
export class ScanFailedError extends Error {
  /**
   * Make the error.
   *
   * @param detail - what went wrong, for the person reading the log
   */
  public constructor(detail: string) {
    super(detail);
    this.name = 'ScanFailedError';
  }
}
