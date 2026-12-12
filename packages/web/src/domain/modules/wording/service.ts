/**
 * @packageDocumentation
 *
 * What the app tells people on GitHub about a run: the summary of a check run
 * on a pull request's preview, and the text of the issue that tracks one
 * check of a site, with the comments that follow it. These are pure
 * functions of the findings, so they are the same wherever they are shown and
 * easy to read in a test. {@link CheckRunText} writes the check run,
 * {@link IssueText} the issue and its comments, and {@link RunReportWriter}
 * gives both one face.
 */

import {
  ReportText,
  MAX_ISSUE_FINDINGS,
  RANK,
  MAX_DATA,
  MAX_LISTED,
  SUMMARY_LISTED,
} from './model';
import type {
  CheckIssueInput,
  CheckIssueText,
  CloseReason,
  Comparison,
  StoredFinding,
  CheckRunOutput,
  Conclusion,
  RunReport,
} from './model';
import type { CheckLookup, ComparisonJudge } from './ports';

/** Writes the texts GitHub is given for a run: check runs, issues and the comments on them. */
export class RunReportWriter {
  readonly #text: ReportText;
  readonly #checkRun: CheckRunText;
  readonly #issue: IssueText;

  /**
   * Make the writer.
   *
   * @param baseline - how a preview compared with its live site ends
   * @param checks - the checks the texts name
   */
  public constructor(baseline: ComparisonJudge, checks: CheckLookup) {
    this.#text = new ReportText();
    this.#checkRun = new CheckRunText(baseline, checks, this.#text);
    this.#issue = new IssueText(checks, this.#text);
  }

  /** See {@link ReportText.safeText}. */
  public safeText(
    ...args: Parameters<ReportText['safeText']>
  ): ReturnType<ReportText['safeText']> {
    return this.#text.safeText(...args);
  }

  /** See {@link ReportText.withinLimit}. */
  public withinLimit(
    ...args: Parameters<ReportText['withinLimit']>
  ): ReturnType<ReportText['withinLimit']> {
    return this.#text.withinLimit(...args);
  }

  /** See {@link ReportText.countsOf}. */
  public countsOf(
    ...args: Parameters<ReportText['countsOf']>
  ): ReturnType<ReportText['countsOf']> {
    return this.#text.countsOf(...args);
  }

  /** See {@link ReportText.amount}. */
  public amount(
    ...args: Parameters<ReportText['amount']>
  ): ReturnType<ReportText['amount']> {
    return this.#text.amount(...args);
  }

  /** See {@link ReportText.conclusionOf}. */
  public conclusionOf(
    ...args: Parameters<ReportText['conclusionOf']>
  ): ReturnType<ReportText['conclusionOf']> {
    return this.#text.conclusionOf(...args);
  }

  /** See {@link ReportText.reportedFindings}. */
  public reportedFindings(
    ...args: Parameters<ReportText['reportedFindings']>
  ): ReturnType<ReportText['reportedFindings']> {
    return this.#text.reportedFindings(...args);
  }

  /** See {@link ReportText.worrying}. */
  public worrying(
    ...args: Parameters<ReportText['worrying']>
  ): ReturnType<ReportText['worrying']> {
    return this.#text.worrying(...args);
  }

  /** See {@link ReportText.rulesNote}. */
  public rulesNote(
    ...args: Parameters<ReportText['rulesNote']>
  ): ReturnType<ReportText['rulesNote']> {
    return this.#text.rulesNote(...args);
  }

  /** See {@link CheckRunText.breakdown}. */
  public breakdown(
    ...args: Parameters<CheckRunText['breakdown']>
  ): ReturnType<CheckRunText['breakdown']> {
    return this.#checkRun.breakdown(...args);
  }

  /** See {@link CheckRunText.conclusionOfReport}. */
  public conclusionOfReport(
    ...args: Parameters<CheckRunText['conclusionOfReport']>
  ): ReturnType<CheckRunText['conclusionOfReport']> {
    return this.#checkRun.conclusionOfReport(...args);
  }

  /** See {@link CheckRunText.dataBlock}. */
  public dataBlock(
    ...args: Parameters<CheckRunText['dataBlock']>
  ): ReturnType<CheckRunText['dataBlock']> {
    return this.#checkRun.dataBlock(...args);
  }

  /** See {@link CheckRunText.comparedTitle}. */
  public comparedTitle(
    ...args: Parameters<CheckRunText['comparedTitle']>
  ): ReturnType<CheckRunText['comparedTitle']> {
    return this.#checkRun.comparedTitle(...args);
  }

  /** See {@link CheckRunText.comparedSummary}. */
  public comparedSummary(
    ...args: Parameters<CheckRunText['comparedSummary']>
  ): ReturnType<CheckRunText['comparedSummary']> {
    return this.#checkRun.comparedSummary(...args);
  }

  /** See {@link CheckRunText.checkRunOutput}. */
  public checkRunOutput(
    ...args: Parameters<CheckRunText['checkRunOutput']>
  ): ReturnType<CheckRunText['checkRunOutput']> {
    return this.#checkRun.checkRunOutput(...args);
  }

  /** See {@link IssueText.issueMarker}. */
  public issueMarker(
    ...args: Parameters<IssueText['issueMarker']>
  ): ReturnType<IssueText['issueMarker']> {
    return this.#issue.issueMarker(...args);
  }

  /** See {@link IssueText.offSnippet}. */
  public offSnippet(
    ...args: Parameters<IssueText['offSnippet']>
  ): ReturnType<IssueText['offSnippet']> {
    return this.#issue.offSnippet(...args);
  }

  /** See {@link IssueText.rulesLink}. */
  public rulesLink(
    ...args: Parameters<IssueText['rulesLink']>
  ): ReturnType<IssueText['rulesLink']> {
    return this.#issue.rulesLink(...args);
  }

  /** See {@link IssueText.checkIssueText}. */
  public checkIssueText(
    ...args: Parameters<IssueText['checkIssueText']>
  ): ReturnType<IssueText['checkIssueText']> {
    return this.#issue.checkIssueText(...args);
  }

  /** See {@link IssueText.closingComment}. */
  public closingComment(
    ...args: Parameters<IssueText['closingComment']>
  ): ReturnType<IssueText['closingComment']> {
    return this.#issue.closingComment(...args);
  }

  /** See {@link IssueText.reopenedComment}. */
  public reopenedComment(
    ...args: Parameters<IssueText['reopenedComment']>
  ): ReturnType<IssueText['reopenedComment']> {
    return this.#issue.reopenedComment(...args);
  }

  /** See {@link IssueText.leftClosedComment}. */
  public leftClosedComment(
    ...args: Parameters<IssueText['leftClosedComment']>
  ): ReturnType<IssueText['leftClosedComment']> {
    return this.#issue.leftClosedComment(...args);
  }

  /** See {@link IssueText.deferredComment}. */
  public deferredComment(
    ...args: Parameters<IssueText['deferredComment']>
  ): ReturnType<IssueText['deferredComment']> {
    return this.#issue.deferredComment(...args);
  }

  /** See {@link IssueText.backComment}. */
  public backComment(
    ...args: Parameters<IssueText['backComment']>
  ): ReturnType<IssueText['backComment']> {
    return this.#issue.backComment(...args);
  }

  /** See {@link IssueText.changedComment}. */
  public changedComment(
    ...args: Parameters<IssueText['changedComment']>
  ): ReturnType<IssueText['changedComment']> {
    return this.#issue.changedComment(...args);
  }

  /** See {@link IssueText.replacedComment}. */
  public replacedComment(
    ...args: Parameters<IssueText['replacedComment']>
  ): ReturnType<IssueText['replacedComment']> {
    return this.#issue.replacedComment(...args);
  }
}

/** Writes the text of issues and of the comments on them. */
export class IssueText {
  readonly #checks: CheckLookup;
  readonly #text: ReportText;

  /**
   * Make the writer.
   *
   * @param checks - the checks the texts name
   * @param text - counts, sorts and cleans what the texts are made of
   */
  public constructor(checks: CheckLookup, text: ReportText) {
    this.#checks = checks;
    this.#text = text;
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
    const check = this.#checks.lookup(input.check);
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
      `Plumbline checked ${input.url}${where} and found ${this.#text.amount(input.findings.length, 'problem')} for **${name}**.`,
      [
        ...listed.map(
          (found) =>
            `- **${found.severity}**: ${this.#text.safeText(found.message)}`,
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
        this.#text.rulesNote(input.source, input.problems ?? []),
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
      body: this.#text.withinLimit(body),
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
      `Please do not close this issue: it tracks the **${this.#checks.lookup(check)?.name ?? check}** check on ${host} and stays open while the problem is there. Plumbline closes it itself once the problem is gone.`,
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
    return `Plumbline found ${this.#text.amount(deferred, 'more problem')} than it opens issues for at once. They get their own issues over the next runs, so your repository is not flooded.`;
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

/** Orders rule ids as `localeCompare` does, without a collator per call. */
const collator = new Intl.Collator();

/** Writes the text of the check run of a preview. */
export class CheckRunText {
  readonly #baseline: ComparisonJudge;
  readonly #checks: CheckLookup;
  readonly #text: ReportText;

  /**
   * Make the writer.
   *
   * @param baseline - how a preview compared with its live site ends
   * @param checks - the checks the texts name
   * @param text - counts, sorts and cleans what the texts are made of
   */
  public constructor(
    baseline: ComparisonJudge,
    checks: CheckLookup,
    text: ReportText,
  ) {
    this.#baseline = baseline;
    this.#checks = checks;
    this.#text = text;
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
        const check = this.#checks.lookup(id);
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

  /** How a run ends: against the live site's findings when it was compared, else on its own. */
  public conclusionOfReport(
    report: Readonly<Pick<RunReport, 'findings' | 'comparison'>>,
  ): Conclusion {
    return report.comparison
      ? this.#baseline.comparisonConclusion(report.comparison)
      : this.#text.conclusionOf(report.findings);
  }

  /**
   * The findings as JSON for a tool (a coding agent reading a failed check), with
   * the text of each finding as the site gave it, made safe to sit inside a code
   * fence. Cut to {@link MAX_DATA} findings so it stays valid JSON.
   */
  public dataBlock(report: Readonly<RunReport>): string {
    const counts = this.#text.countsOf(report.findings);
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
          name: this.#checks.lookup(found.id)?.name ?? found.id,
          severity: found.severity,
          message: found.message,
          reference: this.#checks.lookup(found.id)?.reference ?? null,
        })),
      },
      null,
      1,
    ).replaceAll('`', String.raw`\u0060`);
    return `\`\`\`json\n${json}\n\`\`\``;
  }

  /** The title of a check run that compared the preview with the live site. */
  public comparedTitle(comparison: Readonly<Comparison>, host: string): string {
    const added = this.#text.worrying(comparison.added);
    const addedErrors = added.filter(
      (found) => found.severity === 'error',
    ).length;
    if (addedErrors > 0) {
      return `${this.#text.amount(addedErrors, 'new error')} on ${host}`;
    }
    if (added.length > 0) {
      return `${this.#text.amount(added.length, 'new warning')} on ${host}`;
    }
    const existing = this.#text.worrying(comparison.existing).length;
    return existing > 0
      ? `No new problems on ${host} (${existing} already on ${comparison.host})`
      : `No problems found on ${host}`;
  }

  /** The summary lines of a check run that compared the preview with the live site. */
  public comparedSummary(comparison: Readonly<Comparison>): string {
    const added = this.#text.worrying(comparison.added);
    const existing = this.#text.worrying(comparison.existing).length;
    const fixed = comparison.fixed;
    const counts = [
      this.#text.amount(existing, 'existing issue'),
      added.length === 0 ? 'none new' : `${added.length} new`,
      ...(fixed.length > 0 ? [`${fixed.length} fixed`] : []),
    ].join(', ');
    const worst = added
      .toSorted((a, b) => RANK[a.severity] - RANK[b.severity])
      .slice(0, SUMMARY_LISTED);
    const uncompared = this.#text.worrying(comparison.uncompared).length;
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
            `Fixed by this change: ${fixed.map((found) => this.#checks.lookup(found.id)?.name ?? found.id).join(', ')}.`,
          ]
        : []),
      ...(uncompared > 0
        ? [
            `${this.#text.amount(uncompared, 'finding')} could not be compared, because ${comparison.host} does not run those checks.`,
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
    const { errors, warnings, hints } = this.#text.countsOf(report.findings);
    const foundTitle =
      report.findings.length === 0
        ? `No problems found on ${host}`
        : `${this.#text.amount(errors, 'error')}, ${this.#text.amount(warnings, 'warning')} and ${this.#text.amount(hints, 'hint')} on ${host}`;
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
      this.#text.rulesNote(report.source, report.problems),
    ];
    const text = [
      report.findings.length > 0
        ? this.breakdown(report.findings)
        : 'Nothing found.',
      this.dataBlock(report),
    ].join('\n\n');
    return {
      title,
      summary: this.#text.withinLimit(parts.join('\n\n')),
      text: this.#text.withinLimit(text),
    };
  }
}
