/**
 * @packageDocumentation
 *
 * The summary and the text of the check run a preview reports to GitHub: how
 * many problems the run found and what they are, how the preview compares
 * with its live site, and the data a tool can read. The texts are pure
 * functions of the findings and the rules, so they are the same wherever they
 * are shown and easy to read in a test. The issue texts live in the narrative
 * module. This module owns no table and imports no other module: the catalogue
 * of checks and the judgement of a comparison come in through ports.
 */

import { MAX_DATA, MAX_LISTED, RANK, SUMMARY_LISTED } from './model';
import type {
  CheckRunOutput,
  ReportText,
  Comparison,
  Conclusion,
  RunReport,
  StoredFinding,
} from './model';
import type { CheckLookup, ComparisonJudge } from './ports';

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
