/**
 * @packageDocumentation
 *
 * The plain parts of every text the app writes for a run: making what a person
 * wrote safe to show on GitHub, cutting a text to what GitHub accepts, and
 * counting and sorting findings.
 */

import { MAX_PROBLEMS, MAX_PROBLEM_LENGTH, MAX_TEXT } from './report-model';
import type { IssueLevel, StoredFinding } from './model';
import type { Conclusion, Counts } from './report-model';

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
    // Control characters and line breaks would start a new block.
    const flat = Array.from(text, (char) => {
      const code = char.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? ' ' : char;
    })
      .join('')
      // No mention, issue reference, tag, link or code span.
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
