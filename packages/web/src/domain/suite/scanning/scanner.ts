/**
 * @packageDocumentation
 *
 * Talking to the scanner container from the server side: starting a scan,
 * reading the stream of lines it answers with (the same lines the page reads;
 * see `domain/scans/stream.ts` for the page's reader), and running the jobs the
 * scan queue hands out (see `domain/suite/queue.ts`) in a scanner Durable
 * Object of their own.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';


/** The part of the container's Durable Object namespace the server side uses. */
export interface ScannerNamespace {
  idFromName(name: string): DurableObjectId | string;
  get(id: DurableObjectId | string): {
    fetch(request: Request): Promise<Response>;
  };
}

/** The scanner could not be reached, or the site could not be scanned. */
export class ScanFailedError extends Error {
  public constructor(detail: string) {
    super(detail);
    this.name = 'ScanFailedError';
  }
}

/** The scanner ran, and the site did not answer it. Anything else that goes wrong is the scanner's trouble, not the site's. */
export class SiteUnreachableError extends ScanFailedError {
  public constructor(detail: string) {
    super(detail);
    this.name = 'SiteUnreachableError';
  }
}

/** One finding of a check: its level and its message. */
export class FindingModel extends Model({
  level: z.enum(['error', 'warning', 'hint', 'information']),
  message: z.string(),
}) {}

/** One check's outcome, as much of it as the suite reads. */
export class OutcomeModel extends Model({
  id: z.string(),
  status: z.enum(['passed', 'warned', 'failed', 'skipped']),
  findings: z.array(FindingModel.schema),
}) {}

/** One check's outcome. */
export type ScanOutcome = z.infer<typeof OutcomeModel.schema>;

/** What a scan came to. */
export interface ScanResult {
  /** The address the page was finally served from, after redirects. */
  readonly finalUrl: string;
  /** The page's HTTP status. */
  readonly status: number;
  readonly outcomes: readonly ScanOutcome[];
  /** The same outcomes as the scanner sent them, with every field, to keep as a report. */
  readonly raw: readonly unknown[];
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

/** The path a scanner Durable Object takes a job on; it answers once the job has run. */
export const JOBS_PATH = '/jobs';
