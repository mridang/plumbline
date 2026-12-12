/**
 * @packageDocumentation
 *
 * What the scanner container sends back, as the server side reads it: one
 * check's outcome and what a scan came to.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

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
