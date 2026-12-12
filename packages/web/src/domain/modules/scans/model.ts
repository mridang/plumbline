/**
 * @packageDocumentation
 *
 * What scanning is made of: the jobs a scanner Durable Object is handed (the
 * queue module's own jobs satisfy these structurally), what a scan hands the
 * page (the description of each hint and what became of it), the lines of
 * the scanner's JSON stream the server reads, and the errors a scan ends
 * with. The scanner container (the CLI's engine) produces the outcomes and
 * streams them as JSON lines; the page only reads them.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

/**
 * Scans started from the page are spread over this many scanner objects (a
 * container each), so a busy minute is not one container's queue. They take
 * their share of the containers `max_instances` allows (see `wrangler.jsonc`).
 */
export const INTERACTIVE_SHARDS = 2;

/** The media type of the stream the scanner answers with. */
export const NDJSON = 'application/x-ndjson';

/** The path a scanner Durable Object takes a job on; it answers once the job has run. */
export const JOBS_PATH = '/jobs';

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

/** One unit of work for a scanner. */
export type ScanJob =
  | ({ readonly kind: 'deployment' } & SuiteJob)
  | {
      /** The scheduled re-check of one site found through GitHub. */
      readonly kind: 'recheck';
      readonly userId: number;
      readonly host: string;
      readonly repo: string;
    };

/** An upstream check a hint was taken from. */
export interface HintOrigin {
  readonly source: string;
  readonly title: string;
  readonly url: string;
  readonly docsUrl?: string;
  readonly summary: string;
}

/** Who a hint's fix is for: a deployer, the platform, DNS or mail. */
type HintControl = 'deployer' | 'platform' | 'dns' | 'mail';

/** What the page shows about one hint. */
export interface HintInfo {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** The rule's source, when the hint links one. */
  readonly reference?: string;
  /** The report section the hint is sorted into, and its order on the page. */
  readonly section: string;
  readonly sectionTitle: string;
  readonly sectionOrder: number;
  /** The sources and topics the hint belongs to. */
  readonly groups: readonly string[];
  /** The display group of the section, and the hint's place in the taxonomy. */
  readonly group?: string;
  readonly subsection?: string;
  readonly tags?: readonly string[];
  readonly tier?: 'recommended' | 'advanced' | 'experimental';
  readonly target?: 'web' | 'mail' | 'site';
  readonly control?: HintControl;
  /** The month the hint was added, `YYYY-MM`. */
  readonly added?: string;
  /** Who usually makes the fix, from the hint's section. */
  readonly fixer?: string;
  /** The upstream checks it was taken from; empty for one written here. */
  readonly origins: readonly HintOrigin[];
}

/** How serious a finding is, in the words the page uses. */
type FindingLevel = 'error' | 'warning' | 'hint' | 'information';

/** A page a finding points to for more on the problem or its fix. */
export interface FindingLink {
  readonly url: string;
  readonly text: string;
}

/** One thing a hint reported. */
export interface Finding {
  readonly resource: string;
  readonly message: string;
  readonly level: FindingLevel;
  /** The evidence: the header, the markup or the record at fault. */
  readonly snippet?: string;
  /** What the snippet is written in (`http`, `html`, …). */
  readonly language?: string;
  /** Where in the resource, when the hint knows. */
  readonly line?: number;
  readonly column?: number;
  /** Further reading the hint gave for this finding, besides its own reference. */
  readonly links?: readonly FindingLink[];
}

/** What became of one hint. */
export type HintStatus = 'failed' | 'warned' | 'passed' | 'skipped';

/** One hint's outcome. */
export interface HintOutcome extends HintInfo {
  readonly status: HintStatus;
  /** Why a skipped hint did not run. */
  readonly reason?: string;
  readonly findings: readonly Finding[];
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

/** The stream line that says the page is ready, with where it ended up. */
class ReadyLineModel extends Model({
  type: z.literal('ready'),
  finalUrl: z.string(),
  status: z.number(),
}) {}

/** The stream line that carries one check's outcome. */
class DoneLineModel extends Model({
  type: z.literal('done'),
  outcome: OutcomeModel.schema,
}) {}

/** The stream line that says the page could not be fetched. */
class UnreachableLineModel extends Model({
  type: z.literal('unreachable'),
  detail: z.string(),
}) {}

/** The stream line that ends the scan. */
class EndLineModel extends Model({ type: z.literal('end') }) {}

/** The lines of the scanner's stream the suite reads; others are ignored. */
export const LineSchema = z.discriminatedUnion('type', [
  ReadyLineModel.schema,
  DoneLineModel.schema,
  UnreachableLineModel.schema,
  EndLineModel.schema,
]);

/** The scanner could not be reached, or the site could not be scanned. A caller may try again. */
export class ScanFailedError extends Error {
  /**
   * Make the error.
   *
   * @param detail - what went wrong, in a sentence
   */
  public constructor(detail: string) {
    super(detail);
    this.name = 'ScanFailedError';
  }
}

/**
 * The scanner ran, and the site did not answer it. Anything else that goes
 * wrong is the scanner's trouble, not the site's.
 */
export class SiteUnreachableError extends ScanFailedError {
  /**
   * Make the error.
   *
   * @param detail - what the scanner said about the site
   */
  public constructor(detail: string) {
    super(detail);
    this.name = 'SiteUnreachableError';
  }
}

/** The scanner could not be reached or refused the scan. */
export class ScannerError extends Error {
  /**
   * Make the error.
   *
   * @param detail - what went wrong, in a sentence
   */
  public constructor(detail: string) {
    super(detail);
    this.name = 'ScannerError';
  }
}

/** What has been read of a scan's stream so far. */
export interface Progress {
  readonly ready?: { readonly finalUrl: string; readonly status: number };
  readonly ended: boolean;
  readonly outcomes: readonly ScanOutcome[];
  readonly raw: readonly unknown[];
}
