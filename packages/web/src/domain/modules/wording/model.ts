/**
 * @packageDocumentation
 *
 * What the wording module writes from: the findings of a run, how a preview
 * compares with its live site, the levels the rules set, and the limits GitHub
 * puts on a text. The shapes match what the reports and config modules hold,
 * so a value of theirs fits here without this module importing them.
 * {@link ReportText} counts, sorts and cleans what every text is made of, so
 * a check run and an issue count and cut the same way.
 */

/** One thing a run found. */
export interface StoredFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** How a preview's findings stand against the live site it is a copy of. */
export interface Comparison {
  /** The host of the live site compared with. */
  readonly host: string;
  /** Found on the preview and not on the live site: what the change brought. */
  readonly added: readonly StoredFinding[];
  /** Found on both: not the change's doing. */
  readonly existing: readonly StoredFinding[];
  /** Found on the live site and not on the preview: what the change fixed. */
  readonly fixed: readonly StoredFinding[];
  /** Found by a check the live site's rules do not run, so there is nothing to compare with. */
  readonly uncompared: readonly StoredFinding[];
}

/** How a rule reports. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** Which findings open an issue on production. */
export type IssueLevel = 'error' | 'warning' | 'off';

/** A kind of deployment: the live site, or a preview of a branch. */
export type Environment = 'production' | 'preview';

/** The most findings written out in one summary; the rest are counted. */
export const MAX_LISTED = 40;

/** The most configuration problems written out, and the longest one; the rest are counted or cut. */
export const MAX_PROBLEMS = 20;
/** The longest configuration problem written out, in characters. */
export const MAX_PROBLEM_LENGTH = 200;

/** The longest text sent to GitHub for an issue or a check run (it accepts 65,536 characters). */
export const MAX_TEXT = 60_000;

/** How the summary of a check run ends in GitHub's UI. */
export type Conclusion = 'success' | 'failure' | 'neutral';

/** How many findings there are of each severity. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

/** How severe each severity is, lowest number first, for sorting findings. */
export const RANK: Readonly<Record<StoredFinding['severity'], number>> = {
  error: 0,
  warning: 1,
  hint: 2,
};

/** The most findings the summary of a check lists; the full list is in its text and in the report. */
export const SUMMARY_LISTED = 5;

/** The most findings written into the machine-readable block of a check. */
export const MAX_DATA = 100;

/** What a run reports about one site, for the text below. */
export interface RunReport {
  readonly url: string;
  readonly findings: readonly StoredFinding[];
  /** The configuration file the rules came from; null when there is none. */
  readonly source: string | null;
  readonly problems: readonly string[];
  /** Where the full report can be opened without signing in. */
  readonly reportUrl?: string;
  /** The same report as JSON. */
  readonly dataUrl?: string;
  /** How a preview's findings stand against the live site it is a copy of; none when there is no baseline. */
  readonly comparison?: Comparison;
}

/** What GitHub is given for a check run. */
export interface CheckRunOutput {
  readonly title: string;
  readonly summary: string;
  readonly text: string;
}

/** The most findings written into the issue of one check; the rest are counted. */
export const MAX_ISSUE_FINDINGS = 10;

/** What is needed to write the issue of one check. */
export interface CheckIssueInput {
  readonly repo: string;
  readonly host: string;
  readonly url: string;
  readonly sha: string | null;
  /** The check's id. */
  readonly check: string;
  /** What it found, at the level that opens an issue. */
  readonly findings: readonly StoredFinding[];
  readonly source: string | null;
  /** What is wrong with the configuration file, one sentence each. */
  readonly problems?: readonly string[];
  /** Where the app shows the repository's results, when known. */
  readonly pageUrl?: string;
}

/** What GitHub is given for the issue of a check. */
export interface CheckIssueText {
  readonly title: string;
  readonly body: string;
}

/** Why the app closed an issue on its own. */
export type CloseReason =
  /** The check no longer finds the problem. */
  | 'fixed'
  /** The rules turned the check off. */
  | 'off'
  /** The rules still run the check, but what it finds no longer opens an issue. */
  | 'level'
  /** The check is not in the catalogue any more. */
  | 'removed'
  /** The site is no longer deployed by the repository. */
  | 'undeployed'
  /** Checks for the whole repository were turned off. */
  | 'disabled'
  /** The repository's own `plumbline.yaml` turned checks off (`enabled: false`). */
  | 'config';

/** Cuts text at what a person sees as a character. */
const graphemes = new Intl.Segmenter();

/** Counts, sorts and cleans what a run's texts are made of. */
export class ReportText {
  /**
   * Text from a person's configuration file, made safe to show as Markdown on
   * GitHub: it cannot mention a user or a team, link or embed anything, or break
   * out of the line it is on, and it is no longer than a sentence.
   */
  public safeText(text: string): string {
    const flat = Array.from(text, (char) => {
      const code = char.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? ' ' : char;
    })
      .join('')
      .replaceAll('@', '@\u200B')
      .replaceAll('#', '#\u200B')
      .replaceAll(/[<>[\]`]/gu, "'")
      // A bare address would become a link.
      .replaceAll(/(https?):\/\//giu, '$1:\u200B//');
    return flat.length > MAX_PROBLEM_LENGTH
      ? `${Array.from(graphemes.segment(flat), ({ segment }) => segment)
          .slice(0, MAX_PROBLEM_LENGTH)
          .join('')}...`
      : flat;
  }

  /** Cuts text that is over the limit GitHub accepts. */
  public withinLimit(text: string): string {
    return text.length > MAX_TEXT
      ? `${text.slice(0, MAX_TEXT)}\n\n...(cut short)`
      : text;
  }

  /** The findings of each severity. */
  public countsOf(findings: readonly StoredFinding[]): Counts {
    const count = (severity: StoredFinding['severity']): number =>
      findings.filter((found) => found.severity === severity).length;
    return {
      errors: count('error'),
      warnings: count('warning'),
      hints: count('hint'),
    };
  }

  /** `1 error` or `2 errors`. */
  public amount(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
  }

  /** Errors fail a check; warnings and hints do not. */
  public conclusionOf(findings: readonly StoredFinding[]): Conclusion {
    const { errors, warnings } = this.countsOf(findings);
    if (errors > 0) {
      return 'failure';
    }
    return warnings > 0 ? 'neutral' : 'success';
  }

  /** The findings that open (and keep open) an issue at this level. */
  public reportedFindings(
    findings: readonly StoredFinding[],
    level: IssueLevel,
  ): StoredFinding[] {
    if (level === 'off') {
      return [];
    }
    return findings.filter(
      (found) =>
        found.severity === 'error' ||
        (level === 'warning' && found.severity === 'warning'),
    );
  }

  /** The findings that matter to a pull request: errors and warnings. */
  public worrying(list: readonly StoredFinding[]): StoredFinding[] {
    return list.filter((found) => found.severity !== 'hint');
  }

  /** The part of a summary that says where the rules came from and what is wrong with them. */
  public rulesNote(source: string | null, problems: readonly string[]): string {
    return [
      source
        ? `Rules from \`${source}\`.`
        : 'No `plumbline.yaml` in this repository, so the `plumbline:recommended` rules were used.',
      ...(problems.length > 0
        ? [
            'Problems in the configuration:',
            ...problems
              .slice(0, MAX_PROBLEMS)
              .map((problem) => `- ${this.safeText(problem)}`),
            ...(problems.length > MAX_PROBLEMS
              ? [`- ...and ${problems.length - MAX_PROBLEMS} more.`]
              : []),
          ]
        : []),
    ].join('\n');
  }
}
