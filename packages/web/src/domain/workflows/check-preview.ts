/**
 * @packageDocumentation
 *
 * Checks a preview at the address its deployment names and reports it on the
 * commit, which GitHub shows on the pull request. The check fails only for
 * problems the change brought: the findings are compared with the latest run of
 * the live site the preview is a copy of. What was found is kept under a random
 * id so the check can link to it.
 *
 * Orchestration, listed exception: it was one step of the deployment handler
 * and keeps its order of reads and writes, which the comparison depends on.
 */

import { sink } from '@/utils/log';

import type { GitHubClient } from '@/lib/github';
import type { Deployment } from '@/domain/modules/github';
import type {
  DomainRepository,
  DomainsService,
} from '@/domain/modules/domains';
import type { RunHistoryRepository } from '@/domain/modules/reports';
import type {
  FindingDiffer,
  PreviewBaseline,
  RunFinding,
} from '@/domain/modules/findings';
import type { PreviewReportRepository } from '@/domain/modules/previews';
import type { RunDispatcher, SuitePublisher } from '@/domain/modules/issues';
import type { DeploymentRules } from '@/domain/modules/loader';
import type { RuleEngine } from '@/domain/modules/levels';
import type { RunDeps } from './check-sites';

/** What the step is made of. */
export interface CheckPreviewDependencies {
  readonly runs: RunHistoryRepository;
  readonly domains: DomainRepository;
  readonly previewReports: PreviewReportRepository;
  readonly domainsService: Pick<DomainsService, 'parseHost'>;
  readonly publisher: SuitePublisher;
  readonly dispatcher: RunDispatcher;
  readonly rules: RuleEngine;
  readonly baseline: PreviewBaseline;
  readonly differ: FindingDiffer;
}

/** Checks the previews of deployments. */
export class CheckPreview {
  readonly #d: CheckPreviewDependencies;

  /**
   * Make the step.
   *
   * @param deps - what it is made of
   */
  public constructor(deps: CheckPreviewDependencies) {
    this.#d = deps;
  }

  /**
   * The latest run of the live site a preview is a copy of, or null when there is
   * none to compare with (see `findings/baseline.ts` for how the site is found).
   */
  async #baselineOf(
    userId: number,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
  ): Promise<{ host: string; findings: readonly RunFinding[] } | null> {
    const host = this.#d.baseline.baselineHost({
      environment: deployed.name,
      sites: await this.#d.domains.listDomainsOfRepo(userId, deployed.repo),
      mapping: rules.previews,
    });
    if (host === null) {
      return null;
    }
    const [run] = await this.#d.runs.latestRuns(userId, host, 1);
    return run ? { host, findings: run.findings } : null;
  }

  /**
   * Keeps what a preview's check found under a random id, and says where to read
   * it. Nothing is kept, and the check links to the preview itself, when the
   * app's origin is not known or the report cannot be stored.
   */
  async #keepReport(
    appUrl: string | undefined,
    report: Parameters<PreviewReportRepository['savePreviewReport']>[0],
  ): Promise<{ reportId?: string; reportUrl?: string; dataUrl?: string }> {
    if (!appUrl) {
      return {};
    }
    try {
      const id = await this.#d.previewReports.savePreviewReport(report);
      return {
        reportId: id,
        reportUrl: `${appUrl}/r/${id}`,
        dataUrl: `${appUrl}/api/previews/${id}`,
      };
    } catch (error) {
      sink.error('report not kept', report.repo, error);
      return {};
    }
  }

  /**
   * Checks the preview at the address the deployment names and reports it on the
   * commit. The check fails only for problems the change brought: the findings
   * are compared with the latest run of the live site the preview is a copy of.
   * Without such a site to compare with, any error fails it.
   *
   * @param api - the GitHub client, or null when there is none
   * @param userId - the person
   * @param deployed - the deployment
   * @param rules - the rules the preview is checked with
   * @param deps - what can be given in place of the real thing
   */
  public async run(
    api: GitHubClient | null,
    userId: number,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
    deps: RunDeps,
  ): Promise<void> {
    const { url, sha, repo } = deployed;
    if (!api || !url || !sha || !this.#d.domainsService.parseHost(url).ok) {
      return;
    }
    // A report is kept by commit: the same commit of the same preview is checked
    // once, however often its deployment is reported (unless the rules changed).
    if (
      !deps.force &&
      (await this.#d.previewReports.reportOfCommit(repo, sha, url))
    ) {
      return;
    }
    const checks = await (async () => {
      try {
        if (!deps.run) {
          throw new Error('No scanner is available.');
        }
        const outcome = await deps.run(url);
        return outcome.checks;
      } catch (error) {
        sink.error('preview run failed', repo, url, error);
        await this.#d.publisher
          .publishUnreachable(api, repo, sha, url)
          .catch((failure: unknown) => sink.error('check run failed', failure));
        return null;
      }
    })();
    if (!checks) {
      return;
    }
    const findings = this.#d.differ.findingsOf(
      this.#d.rules.applyLevels(checks, rules.levels),
    );
    const comparison = await this.#baselineOf(userId, deployed, rules)
      .then((baseline) =>
        baseline
          ? this.#d.baseline.compareWithBaseline(
              findings,
              { ...baseline, levels: rules.liveChecks },
              new Set(rules.levels.keys()),
            )
          : undefined,
      )
      .catch((error: unknown) => {
        // Without a baseline the preview is judged on its own, as it was before.
        sink.error('baseline not read', repo, error);
        return null;
      });
    const stored = await this.#keepReport(deps.appUrl, {
      repo,
      sha,
      url,
      findings,
    });
    try {
      await this.#d.publisher.publishCheckRun(api, {
        repo,
        sha,
        url,
        findings,
        ...(comparison ? { comparison } : {}),
        ...stored,
        source: rules.source,
        problems: rules.problems,
      });
    } catch (error) {
      sink.error('check run failed', repo, error);
    }
    if (rules.dispatch) {
      await this.#d.dispatcher.dispatchRun(api, {
        repo,
        environment: 'preview',
        url,
        sha,
        findings,
      });
    }
  }
}
