/**
 * @packageDocumentation
 *
 * The words of the issue that tracks one check of a site, and of the comments
 * that follow it: the title and body when the issue opens, and what is said
 * when it is closed, reopened, left closed, deferred, changed, replaced or
 * back. The texts are pure functions of the findings and the rules, cut to
 * GitHub's limits and clean of anything that could mention a person or break
 * out of a line. The module owns no table and imports no other module: the
 * catalogue of checks and the cleaning of text come in through ports.
 */

import { MAX_ISSUE_FINDINGS, RANK } from './model';
import type { CheckIssueInput, CheckIssueText, CloseReason } from './model';
import type { CheckLookup, TextRules } from './ports';

/** Writes the text of issues and of the comments on them. */
export class IssueText {
  readonly #checks: CheckLookup;
  readonly #text: TextRules;

  /**
   * Make the writer.
   *
   * @param checks - the checks the texts name
   * @param text - counts, sorts and cleans what the texts are made of
   */
  public constructor(checks: CheckLookup, text: TextRules) {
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
