/**
 * @packageDocumentation
 *
 * How the tools' answers are shaped: plain text for the model, and the
 * `structuredContent` the report and domain-list Views draw. Over stored rows,
 * so they are tested without a database.
 */

import { toolResults } from '@/lib/mcp';
import { CheckCatalogue } from '@/domain/modules/checks';
import { SITE_URL } from '@/domain/shell/site';
import type { ToolResult } from '@/lib/mcp';
import type {
  ReportsService,
  Report,
  ReportSummary,
} from '@/domain/modules/reports';
import type { Domain } from '@/domain/modules/domains';
import type {
  DomainListData,
  ReportData,
  ReportProblem,
  ReportTally,
  ToolContent,
} from './ui-types';

const checkCatalogue = new CheckCatalogue();

/** The page on plumbline that lists the domains. */
export const DOMAINS_LINK = `${SITE_URL}/domains`;

/** The most findings of one check that go to the model and the View. */
const FINDINGS_SHOWN = 5;

/** The longest evidence snippet passed on. */
const SNIPPET_MAX = 400;

/** Shapes what the tools answer with. */
export class ToolAnswers {
  readonly #reports: ReportsService;

  /** @param reports - reads the outcomes stored in a report */
  public constructor(reports: ReportsService) {
    this.#reports = reports;
  }

  /** The page on plumbline that shows a domain and runs its checks. */
  public domainLink(domain: Readonly<Pick<Domain, 'id'>>): string {
    return `${SITE_URL}/domains/${domain.id}`;
  }

  /** The four counts of a report, as a line. */
  public tallyLine(report: Readonly<ReportTally>): string {
    return `${report.failed} failed, ${report.warned} warned, ${report.passed} passed, ${report.skipped} skipped`;
  }

  /** The report View's data for a stored report: every check that failed or warned, failures first. */
  public reportData(
    domain: Readonly<Domain>,
    report: Readonly<Report>,
  ): ReportData {
    const outcomes = this.#reports.reportResource(report).outcomes;
    const problems: ReportProblem[] = (['failed', 'warned'] as const).flatMap(
      (status) =>
        outcomes
          .filter((o) => o.status === status)
          .map((o) => {
            const check = checkCatalogue.findCheck(o.id);
            return {
              id: o.id,
              name: o.name,
              status,
              findings: o.findings.slice(0, FINDINGS_SHOWN).map((f) => ({
                message: f.message,
                resource: f.resource,
                ...(f.snippet
                  ? { snippet: f.snippet.slice(0, SNIPPET_MAX) }
                  : {}),
              })),
              ...(check?.fixer ? { fixer: check.fixer } : {}),
              ...(check?.reference ? { reference: check.reference } : {}),
            };
          }),
    );
    return {
      host: domain.host,
      url: report.url,
      created_at: report.created_at,
      link: this.domainLink(domain),
      passed: report.passed,
      warned: report.warned,
      failed: report.failed,
      skipped: report.skipped,
      problems,
    };
  }

  /** What the model reads about a report: the tally, then each problem with its first findings. */
  public reportText(data: Readonly<ReportData>): string {
    const lines = [
      `Report for ${data.host} (${data.url}), scanned ${data.created_at}: ${this.tallyLine(data)}.`,
      ...data.problems.flatMap((problem) => [
        `\n${problem.status.toUpperCase()} ${problem.id}: ${problem.name}`,
        ...problem.findings.flatMap((finding) => [
          `- ${finding.message} (${finding.resource})`,
          ...(finding.snippet
            ? [`  ${finding.snippet.replaceAll(/\s+/gu, ' ')}`]
            : []),
        ]),
        ...(problem.fixer ? [`Usually fixed in: ${problem.fixer}.`] : []),
        ...(problem.reference ? [`Rule: ${problem.reference}`] : []),
      ]),
      ...(data.problems.length === 0 ? ['Nothing failed or warned.'] : []),
      `\nOpen it on Plumbline: ${data.link}`,
    ];
    return lines.join('\n');
  }

  /** A report result: text for the model, data for the View. */
  public reportResult(
    domain: Readonly<Domain>,
    report: Readonly<Report>,
  ): ToolResult<ToolContent> {
    const data = this.reportData(domain, report);
    return {
      ...toolResults.textResult(this.reportText(data)),
      structuredContent: data,
    };
  }

  /** The domain list result: one line per domain for the model, data for the View. */
  public domainListResult(
    domains: readonly {
      readonly domain: Domain;
      readonly checks: number;
      readonly latest?: ReportSummary;
    }[],
    totalChecks: number,
  ): ToolResult<ToolContent> {
    const data: DomainListData = {
      total_checks: totalChecks,
      link: DOMAINS_LINK,
      domains: domains.map(({ domain, checks, latest }) => ({
        id: domain.id,
        host: domain.host,
        checks,
        ...(latest
          ? {
              latest: {
                passed: latest.passed,
                warned: latest.warned,
                failed: latest.failed,
                skipped: latest.skipped,
                created_at: latest.created_at,
              },
            }
          : {}),
      })),
    };
    const text =
      domains.length === 0
        ? 'The user has no domains yet.'
        : domains
            .map(({ domain, checks, latest }) => {
              const newest = latest
                ? `newest scan ${latest.created_at}: ${this.tallyLine(latest)}`
                : 'not scanned yet';
              return `- ${domain.host}: ${checks} of ${totalChecks} checks; ${newest}`;
            })
            .join('\n');
    return { ...toolResults.textResult(text), structuredContent: data };
  }

  /** The name of a check, or its id when it no longer exists. */
  public checkName(id: string): string {
    return checkCatalogue.findCheck(id)?.name ?? id;
  }
}
