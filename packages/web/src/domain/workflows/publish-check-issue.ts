/**
 * @packageDocumentation
 *
 * Puts what a check of the live site found on GitHub: each site's problems on
 * an issue of their own, the event of the run for the repository's workflows,
 * and the closing of the issues of checks the rules no longer ask for and of
 * sites the repository no longer deploys. Nothing here may fail the delivery: a
 * problem reaching GitHub is logged and the run goes on.
 *
 * Orchestration, listed exception: it was one step of the deployment handler
 * and keeps its order of writes to GitHub, which the issues' pacing depends on.
 */

import { sink } from '@/utils/log';

import type { GitHubClient } from '@/lib/github';
import type { Deployment } from '@/domain/modules/github';
import type { DomainRepository } from '@/domain/modules/domains';
import type { RunDispatcher, SuitePublisher } from '@/domain/modules/issues';
import type { ResolvedRules } from '@/domain/modules/config';
import type { RunDeps, SiteOutcome } from './check-sites';

/** What the step is made of. */
export interface PublishCheckIssuesDependencies {
  readonly domains: DomainRepository;
  readonly publisher: SuitePublisher;
  readonly dispatcher: RunDispatcher;
}

/** Reports the outcomes of a live site's check on GitHub. */
export class PublishCheckIssues {
  readonly #domains: DomainRepository;
  readonly #publisher: SuitePublisher;
  readonly #dispatcher: RunDispatcher;

  /**
   * Make the step.
   *
   * @param deps - what it is made of
   */
  public constructor(deps: PublishCheckIssuesDependencies) {
    this.#domains = deps.domains;
    this.#publisher = deps.publisher;
    this.#dispatcher = deps.dispatcher;
  }

  /**
   * Reports each problem of the repository's sites on its own issue. The issues
   * of checks the rules no longer ask for, and of sites the repository no
   * longer deploys, are closed.
   *
   * @param api - the GitHub client, or null when there is none
   * @param userId - the person
   * @param deployed - the deployment
   * @param rules - the rules it was checked with
   * @param outcomes - what each site's run came to
   * @param deps - what can be given in place of the real thing
   */
  public async run(
    api: GitHubClient | null,
    userId: number,
    deployed: Readonly<Deployment>,
    rules: ResolvedRules,
    outcomes: readonly SiteOutcome[],
    deps: RunDeps,
  ): Promise<void> {
    const publisher = this.#publisher;
    const origin = api
      ? publisher.originOf(api, deployed.repo, deployed.sha)
      : undefined;
    // One budget for the whole repository, so a monorepo's first run is as calm
    // as a single site's.

    const budget = publisher.newBudget();
    const pause = deps.pause ?? (async () => publisher.pauseBetweenWrites());
    // eslint-disable-next-line functional/no-loop-statements -- sites are reported one after another so GitHub writes keep their order and pace
    for (const outcome of outcomes) {
      // Nothing to say about a site that was not looked at. A site that looks as
      // it did is still synced, because an issue may not match what it found
      // (the last update failed, or a person deleted it).
      if (!api || outcome.skipped || !outcome.url) {
        continue;
      }
      try {
        await publisher.syncIssues(api, {
          repo: deployed.repo,
          host: outcome.host,
          sha: deployed.sha,
          url: outcome.url,
          findings: outcome.findings ?? [],
          notRun: outcome.notRun ?? [],
          levels: rules.levels,
          origin,
          budget,
          pause,
          ...(deps.appUrl
            ? { pageUrl: `${deps.appUrl}/repos/${deployed.repo}` }
            : {}),
          level: rules.issues,
          source: rules.source,
          problems: rules.problems,
        });
      } catch (error) {
        sink.error('issue sync failed', deployed.repo, outcome.host, error);
      }
      if (rules.dispatch) {
        await this.#dispatcher.dispatchRun(api, {
          repo: deployed.repo,
          environment: 'production',
          url: outcome.url,
          sha: deployed.sha,
          findings: outcome.findings ?? [],
        });
      }
    }
    if (!api) {
      return;
    }
    try {
      await publisher.noteDeferred(api, deployed.repo, budget);
      // The sites the repository still deploys; the issues of any other are closed.
      const sites = await this.#domains.listDomainsOfRepo(
        userId,
        deployed.repo,
      );
      const hosts = new Set(sites.map((site) => site.host));
      await publisher.closeUndeployed(api, {
        repo: deployed.repo,
        hosts,
        sha: deployed.sha,
        source: rules.source,
        pause,
      });
    } catch (error) {
      sink.error('issue cleanup failed', deployed.repo, error);
    }
  }
}
