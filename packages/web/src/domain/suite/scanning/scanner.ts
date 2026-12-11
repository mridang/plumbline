/**
 * @packageDocumentation
 *
 * Talking to the scanner container from the server side: starting a scan,
 * reading the stream of lines it answers with (the same lines the page reads;
 * see `domain/scans/stream.ts` for the page's reader), and running the jobs the
 * scan queue hands out (see `modules/queue/scan-queue.ts`) in a scanner Durable
 * Object of their own.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';
import { ScanFailedError } from '@/domain/modules/queue';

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

/** The path a scanner Durable Object takes a job on; it answers once the job has run. */
export const JOBS_PATH = '/jobs';
