/**
 * @packageDocumentation
 *
 * What goes through the scan queue: the jobs, the messages that name them and
 * the scanner namespace they are run in.
 */

import type { Queue } from '@/lib/core';

/** The part of the container's Durable Object namespace the server side uses. */
export interface ScannerNamespace {
  idFromName(name: string): DurableObjectId | string;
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

/** What a message says: which job to run. The job itself is in D1. */
export interface ScanMessage {
  readonly key: string;
  readonly seq: number;
}

/** The queue the producers send scan messages to: the platform's queue, behind the core interface. */
export type ScanQueue = Queue<ScanMessage>;
