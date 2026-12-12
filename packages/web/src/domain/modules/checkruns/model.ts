/**
 * @packageDocumentation
 *
 * What a check run on a preview works with: the report of a preview run, the
 * findings it holds and the comparison with the live site, and the text GitHub
 * shows for the check. The shapes are declared here as this module reads them;
 * the words that fill them in are another module, reached through a port.
 */

/** One problem a check found. */
export interface StoredFinding {
  /** The id of the hint that found it. */
  readonly id: string;
  /** How serious it is. */
  readonly severity: 'error' | 'warning' | 'hint';
  /** What is wrong. */
  readonly message: string;
}

/** How a preview's findings stand against the live site. */
export interface Comparison {
  /** The live host compared with. */
  readonly host: string;
  /** Findings the preview has and the live site does not. */
  readonly added: readonly StoredFinding[];
  /** Findings both have. */
  readonly existing: readonly StoredFinding[];
  /** Findings the live site has and the preview does not. */
  readonly fixed: readonly StoredFinding[];
  /** Findings that could not be compared. */
  readonly uncompared: readonly StoredFinding[];
}

/** What a run of the checks found on an address. */
export interface RunReport {
  /** The address that was checked. */
  readonly url: string;
  /** What was found. */
  readonly findings: readonly StoredFinding[];
  /** The configuration file the rules came from, or null for the defaults. */
  readonly source: string | null;
  /** What was wrong with the rules themselves. */
  readonly problems: readonly string[];
  /** The address of the full report. */
  readonly reportUrl?: string;
  /** The address of the run's data. */
  readonly dataUrl?: string;
  /** How a preview compares with the live site. */
  readonly comparison?: Comparison;
}

/** How a check run ends. */
export type Conclusion = 'success' | 'failure' | 'neutral';

/** What a check run shows. */
export interface CheckRunOutput {
  /** The title. */
  readonly title: string;
  /** The short summary. */
  readonly summary: string;
  /** The full text. */
  readonly text: string;
}

/** A run of a preview, with what is needed to report it. */
export interface PreviewReport extends RunReport {
  /** The repository the preview belongs to. */
  readonly repo: string;
  /** The commit the preview was built from; the check run is put on it. */
  readonly sha: string;
  /** The id of the stored report; the check's own id for it. */
  readonly reportId?: string;
}

/** The name the check run is shown under. */
export const CHECK_NAME = 'Plumbline';
