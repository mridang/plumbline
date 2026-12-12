/**
 * @packageDocumentation
 *
 * Runs one queued job to its end in the scanner Durable Object: the scheduled
 * re-check of one site, or the checks a deployment started. The report is
 * saved, the run recorded, the sites updated, the issues kept and the
 * dashboards told by the steps it calls.
 */

import { sink } from '@/utils/log';
import { SiteUnreachableError } from '@/domain/modules/scans';
import type { GithubService } from '@/domain/modules/github';
import type { Live } from '@/domain/modules/live';
import type { PlanLimits } from '@/domain/modules/limits';
import type { ScanJob } from '@/domain/modules/queue';
import type { DisabledRepository } from '@/domain/modules/repositories';
import type { SuiteRun } from '@/domain/modules/outcomes';
import type { CheckSites } from './check-sites';
import type { HandleDeployment } from './handle-deployment';

/** What the workflow is made of. */
export interface RunQueuedScanDependencies {
  /** Which repositories are off. */
  readonly disabled: Pick<DisabledRepository, 'isRepoDisabled'>;
  /** Talks to GitHub as the app. */
  readonly github: Pick<GithubService, 'config'>;
  /** What one Worker invocation may do, by plan. */
  readonly limits: PlanLimits;
  /** Checks one site. */
  readonly checkSites: Pick<CheckSites, 'checkSite'>;
  /** Handles a deployment. */
  readonly handleDeployment: Pick<HandleDeployment, 'run'>;
}

/** Where the scans of a job come from and who is told. */
export interface QueuedScanWork {
  /** The Worker's settings. */
  readonly env: Readonly<{ WORKERS_PLAN?: string }>;
  /** Tells the dashboards what is checking and what was found. */
  readonly live: Live;
  /** Scans an address and builds its run. */
  readonly scan: (url: string) => Promise<SuiteRun>;
}

/** Runs queued scan jobs. */
export class RunQueuedScan {
  readonly #d: RunQueuedScanDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: RunQueuedScanDependencies) {
    this.#d = deps;
  }

  /**
   * Run one queued job to its end. Throws when the scanner itself failed (the
   * probe was busy or down, the stream broke), so that the queue tries the job
   * again; a site that does not answer is not a failure, it is a result.
   *
   * @param job - the job
   * @param work - where the scans come from and who is told
   */
  public async run(
    job: Readonly<ScanJob>,
    work: Readonly<QueuedScanWork>,
  ): Promise<void> {
    // eslint-disable-next-line functional/no-let -- set by the `run` callback while the job runs, read after it
    let trouble: Error | undefined;
    const run = async (url: string): Promise<SuiteRun> => {
      try {
        return await work.scan(url);
      } catch (error) {
        if (!(error instanceof SiteUnreachableError)) {
          trouble =
            error instanceof Error
              ? error
              : new Error('The scan failed.', { cause: error });
        }
        throw error;
      }
    };
    const {
      limits: plan,
      disabled,
      checkSites,
      github,
      handleDeployment,
    } = this.#d;
    const limits = plan.scanLimits(plan.readLimits(work.env));
    const { live } = work;
    if (job.kind === 'recheck') {
      if (!(await disabled.isRepoDisabled(job.repo))) {
        await checkSites.checkSite(
          job.userId,
          { host: job.host, repo: job.repo, sha: null },
          { kind: 'scheduled', limits, live, run },
        );
      }
    } else {
      if (!github.config) {
        sink.error('suite job dropped: GitHub is not set up');
        return;
      }
      await handleDeployment.run(job.installationId, job.userId, job.deployed, {
        limits,
        live,
        run,
        ...(job.appUrl ? { appUrl: job.appUrl } : {}),
        ...(job.force ? { force: true } : {}),
      });
    }
    if (trouble) {
      throw trouble;
    }
  }
}
