/**
 * @packageDocumentation
 *
 * What the app tells people on GitHub about a run: the summary of a check run
 * on a pull request's preview, and the text of the issue that tracks a site's
 * problems. These are pure functions of the findings, so they are the same
 * wherever they are shown and easy to read in a test.
 */

import { findCheck } from '@/domain/modules/checks';
import type { Comparison, PreviewBaseline } from '../findings/baseline';
import type { IssueLevel } from '@/domain/modules/config';
import type { StoredFinding } from '../findings/diff';

/** Orders rule ids as `localeCompare` does, without a collator per call. */
const collator = new Intl.Collator();

/** Cuts text at what a person sees as a character. */
const graphemes = new Intl.Segmenter();

/** The most findings written out in one summary; the rest are counted. */
export const MAX_LISTED = 40;

/** The most configuration problems written out, and the longest one; the rest are counted or cut. */
export const MAX_PROBLEMS = 20;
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

const RANK: Readonly<Record<StoredFinding['severity'], number>> = {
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
interface CheckRunOutput {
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
interface CheckIssueText {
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

/** Writes the texts GitHub is given for a run: check runs, issues and the comments on them. */
export class RunReportWriter {
  readonly #baseline: PreviewBaseline;

  /**
   * Make the writer.
   *
   * @param baseline - how a preview compared with its live site ends
   */
  public constructor(baseline: PreviewBaseline) {
    this.#baseline = baseline;
  }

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

  /** The findings grouped by rule, the rules with the worst findings first, as Markdown. */
  public breakdown(
    findings: readonly StoredFinding[],
    limit = MAX_LISTED,
  ): string {
    const byRule = new Map<string, StoredFinding[]>(
      Array.from(
        new Set(findings.map((found) => found.id)),
        (id): [string, StoredFinding[]] => [
          id,
          findings.filter((found) => found.id === id),
        ],
      ),
    );
    const worst = (list: readonly StoredFinding[]): number =>
      Math.min(...list.map((found) => RANK[found.severity]));
    const rules = [...byRule].toSorted(
      ([a, left], [b, right]) =>
        worst(left) - worst(right) || collator.compare(a, b),
    );
    const { lines, listed } = rules.reduce<{
      readonly lines: readonly string[];
      readonly listed: number;
    }>(
      (written, [id, list]) => {
        if (written.listed >= limit) {
          return written;
        }
        const check = findCheck(id);
        const shown = list
          .toSorted((a, b) => RANK[a.severity] - RANK[b.severity])
          .slice(0, limit - written.listed);
        return {
          lines: [
            ...written.lines,
            `#### ${check?.name ?? id} (\`${id}\`)`,
            ...(check?.reference
              ? [`[Why it matters](${check.reference})`]
              : []),
            '',
            ...shown.map(
              (found) => `- **${found.severity}**: ${found.message}`,
            ),
            '',
          ],
          listed: written.listed + shown.length,
        };
      },
      { lines: [], listed: 0 },
    );
    return [
      ...lines,
      ...(findings.length > listed
        ? [`...and ${findings.length - listed} more.`]
        : []),
    ]
      .join('\n')
      .trim();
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

  /** How a run ends: against the live site's findings when it was compared, else on its own. */
  public conclusionOfReport(
    report: Readonly<Pick<RunReport, 'findings' | 'comparison'>>,
  ): Conclusion {
    return report.comparison
      ? this.#baseline.comparisonConclusion(report.comparison)
      : this.conclusionOf(report.findings);
  }

  /**
   * The findings as JSON for a tool (a coding agent reading a failed check), with
   * the text of each finding as the site gave it, made safe to sit inside a code
   * fence. Cut to {@link MAX_DATA} findings so it stays valid JSON.
   */
  public dataBlock(report: Readonly<RunReport>): string {
    const counts = this.countsOf(report.findings);
    const json = JSON.stringify(
      {
        version: 1,
        url: report.url,
        conclusion: this.conclusionOfReport(report),
        ...counts,
        ...(report.comparison
          ? {
              baseline: {
                site: report.comparison.host,
                new: report.comparison.added.length,
                existing: report.comparison.existing.length,
                fixed: report.comparison.fixed.length,
                uncompared: report.comparison.uncompared.length,
              },
            }
          : {}),
        report: report.reportUrl ?? null,
        json: report.dataUrl ?? null,
        truncated: report.findings.length > MAX_DATA,
        findings: report.findings.slice(0, MAX_DATA).map((found) => ({
          id: found.id,
          name: findCheck(found.id)?.name ?? found.id,
          severity: found.severity,
          message: found.message,
          reference: findCheck(found.id)?.reference ?? null,
        })),
      },
      null,
      1,
    ).replaceAll('`', String.raw`\u0060`);
    return `\`\`\`json\n${json}\n\`\`\``;
  }

  /** The findings that matter to a pull request: errors and warnings. */
  public worrying(list: readonly StoredFinding[]): StoredFinding[] {
    return list.filter((found) => found.severity !== 'hint');
  }

  /** The title of a check run that compared the preview with the live site. */
  public comparedTitle(comparison: Readonly<Comparison>, host: string): string {
    const added = this.worrying(comparison.added);
    const addedErrors = added.filter(
      (found) => found.severity === 'error',
    ).length;
    if (addedErrors > 0) {
      return `${this.amount(addedErrors, 'new error')} on ${host}`;
    }
    if (added.length > 0) {
      return `${this.amount(added.length, 'new warning')} on ${host}`;
    }
    const existing = this.worrying(comparison.existing).length;
    return existing > 0
      ? `No new problems on ${host} (${existing} already on ${comparison.host})`
      : `No problems found on ${host}`;
  }

  /** The summary lines of a check run that compared the preview with the live site. */
  public comparedSummary(comparison: Readonly<Comparison>): string {
    const added = this.worrying(comparison.added);
    const existing = this.worrying(comparison.existing).length;
    const fixed = comparison.fixed;
    const counts = [
      this.amount(existing, 'existing issue'),
      added.length === 0 ? 'none new' : `${added.length} new`,
      ...(fixed.length > 0 ? [`${fixed.length} fixed`] : []),
    ].join(', ');
    const worst = added
      .toSorted((a, b) => RANK[a.severity] - RANK[b.severity])
      .slice(0, SUMMARY_LISTED);
    const uncompared = this.worrying(comparison.uncompared).length;
    const lines = [
      `Compared with the latest check of ${comparison.host}: ${counts}. Only problems this change adds fail the check.`,
      ...(worst.length > 0
        ? [
            [
              ...worst.map(
                (found) => `- **new ${found.severity}**: ${found.message}`,
              ),
              ...(added.length > worst.length
                ? [
                    `- ...and ${added.length - worst.length} more new in the report.`,
                  ]
                : []),
            ].join('\n'),
          ]
        : []),
      ...(fixed.length > 0
        ? [
            `Fixed by this change: ${fixed.map((found) => findCheck(found.id)?.name ?? found.id).join(', ')}.`,
          ]
        : []),
      ...(uncompared > 0
        ? [
            `${this.amount(uncompared, 'finding')} could not be compared, because ${comparison.host} does not run those checks.`,
          ]
        : []),
    ];
    return lines.join('\n\n');
  }

  /**
   * The title, a short summary and the full text of the check run that reports a
   * preview. The summary says what was found in a few lines and links to the
   * report; the text has every finding by rule, then the same findings as JSON, so
   * whoever reads the check (a person, or an agent with only the GitHub API) has
   * everything without signing in anywhere.
   */
  public checkRunOutput(report: Readonly<RunReport>): CheckRunOutput {
    const host = new URL(report.url).host;
    const { errors, warnings, hints } = this.countsOf(report.findings);
    const foundTitle =
      report.findings.length === 0
        ? `No problems found on ${host}`
        : `${this.amount(errors, 'error')}, ${this.amount(warnings, 'warning')} and ${this.amount(hints, 'hint')} on ${host}`;
    const title = report.comparison
      ? this.comparedTitle(report.comparison, host)
      : foundTitle;
    const worst = report.findings
      .toSorted((a, b) => RANK[a.severity] - RANK[b.severity])
      .slice(0, SUMMARY_LISTED);
    const more = report.findings.length - worst.length;
    const found = [
      ...worst.map(
        (finding) => `- **${finding.severity}**: ${finding.message}`,
      ),
      ...(more > 0 ? [`- ...and ${more} more in the report.`] : []),
    ].join('\n');
    const detail = report.comparison
      ? this.comparedSummary(report.comparison)
      : found;
    const parts = [
      `Checked ${report.url}`,
      ...(report.reportUrl
        ? [`[Open the full report](${report.reportUrl})`]
        : []),
      // With no finding and no comparison there is nothing more to list.
      ...(report.comparison || report.findings.length > 0 ? [detail] : []),
      this.rulesNote(report.source, report.problems),
    ];
    const text = [
      report.findings.length > 0
        ? this.breakdown(report.findings)
        : 'Nothing found.',
      this.dataBlock(report),
    ].join('\n\n');
    return {
      title,
      summary: this.withinLimit(parts.join('\n\n')),
      text: this.withinLimit(text),
    };
  }

  /** The marker that ties an issue to a check of a site, in the first line of its text. */
  public issueMarker(host: string, check: string): string {
    return `<!-- plumbline:${host}:${check} -->`;
  }

  /** The `plumbline.yaml` lines that turn one check off, as a fenced block. */
  public offSnippet(check: string): string {
    return ['```yaml', 'rules:', `  ${check}: off`, '```'].join('\n');
  }

  /** Where the rules are, as a Markdown link when the file and commit are known. */
  public rulesLink(
    repo: string,
    source: string | null,
    sha: string | null,
  ): string {
    const file = source ?? 'plumbline.yaml';
    return source
      ? `[\`${source}\`](https://github.com/${repo}/blob/${sha ?? 'HEAD'}/${source})`
      : `\`${file}\``;
  }

  /** The title and Markdown of the issue that tracks one check of a site. */
  public checkIssueText(input: Readonly<CheckIssueInput>): CheckIssueText {
    const check = findCheck(input.check);
    const name = check?.name ?? input.check;
    const where = input.sha ? ` at commit \`${input.sha.slice(0, 7)}\`` : '';
    const listed = input.findings
      .toSorted((a, b) => RANK[a.severity] - RANK[b.severity])
      .slice(0, MAX_ISSUE_FINDINGS);
    const more = input.findings.length - listed.length;
    const fix = [
      check?.description,
      check?.fixer ? `This is usually fixed in the ${check.fixer}.` : undefined,
      check?.reference ? `[Why it matters](${check.reference})` : undefined,
    ].filter((part): part is string => part !== undefined && part !== '');
    const body = [
      this.issueMarker(input.host, input.check),
      `Plumbline checked ${input.url}${where} and found ${this.amount(input.findings.length, 'problem')} for **${name}**.`,
      [
        ...listed.map(
          (found) => `- **${found.severity}**: ${this.safeText(found.message)}`,
        ),
        ...(more > 0 ? [`- ...and ${more} more.`] : []),
      ].join('\n'),
      ['### How to fix', ...(fix.length > 0 ? [fix.join(' ')] : [])].join(
        '\n\n',
      ),
      [
        '### Not needed?',
        `If you do not need this check, turn it off in ${this.rulesLink(input.repo, input.source, input.sha)}, in the root of the repository:`,
        this.offSnippet(input.check),
        'The next deployment closes this issue by itself.',
        this.rulesNote(input.source, input.problems ?? []),
      ].join('\n\n'),
      [
        'Plumbline keeps one issue for each check of each site. It updates this one when the problem changes and closes it when the problem is gone. Please leave it open until then.',
        input.pageUrl ? `[Open the results](${input.pageUrl})` : undefined,
      ]
        .filter((part): part is string => part !== undefined)
        .join('\n\n'),
    ].join('\n\n');
    return {
      title: `[Plumbline] ${name} on ${input.host}`,
      body: this.withinLimit(body),
    };
  }

  /** The comment that goes with closing an issue. */
  public closingComment(
    reason: CloseReason,
    input: Readonly<{
      repo: string;
      host: string;
      source: string | null;
      sha: string | null;
      /** Where the fix came in: a pull request or a commit. */
      where: string;
    }>,
  ): string {
    const rules = this.rulesLink(input.repo, input.source, input.sha);
    switch (reason) {
      case 'fixed': {
        return `Plumbline no longer finds this problem as of ${input.where}, so this issue is closed. It opens again if the problem comes back.`;
      }
      case 'off': {
        return `This check is turned off by the rules in ${rules}, so Plumbline stopped tracking it and closed this issue. If you turn it on again and the problem is still there, a new issue is opened.`;
      }
      case 'level': {
        return `What this check finds no longer opens an issue under the rules in ${rules}, so this issue is closed. The results in Plumbline still show it.`;
      }
      case 'removed': {
        return 'Plumbline no longer has this check, so this issue is closed.';
      }
      case 'disabled': {
        return 'Checks for this repository were turned off in Plumbline, so Plumbline stopped tracking this issue and closed it. If you turn checks back on and the problem is still there, a new issue is opened.';
      }
      case 'config': {
        return 'Checks for this repository were turned off in `plumbline.yaml` (`enabled: false`), so Plumbline stopped tracking this issue and closed it. Set `enabled: true` (or remove the key) and checks resume with the next deployment; if the problem is still there, a new issue is opened.';
      }
      case 'undeployed': {
        return `${input.host} is no longer deployed from this repository, so Plumbline stopped checking it and closed this issue.`;
      }
      default: {
        return reason satisfies never;
      }
    }
  }

  /** The comment when a person closed an issue while the problem is still there and the app reopened it. */
  public reopenedComment(check: string, host: string): string {
    return [
      `Please do not close this issue: it tracks the **${findCheck(check)?.name ?? check}** check on ${host} and stays open while the problem is there. Plumbline closes it itself once the problem is gone.`,
      `If you do not need this check, turn it off in \`plumbline.yaml\` instead:`,
      this.offSnippet(check),
      'The next deployment closes this issue by itself.',
    ].join('\n\n');
  }

  /** The comment when a person closed the issue again and again, and the app stops reopening it. */
  public leftClosedComment(check: string): string {
    return [
      'This issue was closed again while the problem is still there, so Plumbline will leave it closed and will not reopen it. The problem is still reported in Plumbline.',
      `To stop checking it, turn it off in \`plumbline.yaml\`:`,
      this.offSnippet(check),
    ].join('\n\n');
  }

  /** The comment on the last issue opened in a run, when more problems than the limit were found. */
  public deferredComment(deferred: number): string {
    return `Plumbline found ${this.amount(deferred, 'more problem')} than it opens issues for at once. They get their own issues over the next runs, so your repository is not flooded.`;
  }

  /** The comment when a person reopens an issue the app had left closed, or when the problems return. */
  public backComment(where: string): string {
    return `This problem is back as of ${where}, so this issue is open again.`;
  }

  /** The comment when the problem changed after a person closed the issue. */
  public changedComment(where: string): string {
    return `Plumbline found a different problem as of ${where}, so this issue is open again.`;
  }

  /** The comment on an issue of the old kind (one for a whole site), which is closed. */
  public replacedComment(): string {
    return 'Plumbline now keeps one issue for each check instead of one for the whole site, so this issue is closed. Each problem that is still there has its own issue.';
  }
}
