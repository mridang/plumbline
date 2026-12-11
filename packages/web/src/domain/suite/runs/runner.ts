/**
 * @packageDocumentation
 *
 * What a successful deployment on GitHub starts: the checks on each site found
 * in that repository, run by the scanner container and compared with the
 * previous run of the same site so a deployment that broke something (or fixed
 * it) is visible.
 *
 * A scan is the container's work and takes tens of seconds, so a handful of
 * sites are checked together and the rest are left for the next deployment.
 */

import { sink } from '@/utils/log';

import { FREE_LIMITS } from '../scanning/limits';
import { SiteUnreachableError } from '../scanning/scanner';
import type { Limits, PlanLimits } from '../scanning/limits';
import type { SuiteConfig } from '../config/parser';
import type { SuiteRunBuilder, SuiteRun } from './run-builder';
import type { RuleEngine, Level } from '../config/rules';
import type { FindingDiffer, Changes } from '../findings/differ';
import type { StoredFinding } from '../findings/diff';
import type { RunReportWriter } from './report-writer';
import type { SiteAddressParser } from '../config/addresses';
import type { DomainRepository } from '@/domain/domains';
import type { SuiteRepository, SuiteRunKind } from '../repositories/state';
import type { Live } from '@/domain/live';

/** Sites checked for one deployment on the Free plan. */
export const MAX_SITES = FREE_LIMITS.maxSites;

/** Environment names that are a preview, a staging copy or a review app, not the live site. */
const PREVIEW =
  /preview|staging|review|dev|pull[-_ ]?request|(^|[-_ ])pr[-_ ]?\d/iu;

/** The parts of a `deployment_status` delivery the checks need. */
export interface DeploymentStatus {
  readonly deployment_status?: {
    readonly state?: string;
    readonly environment?: string;
    /** Where the deployed site can be reached. */
    readonly environment_url?: string;
  };
  readonly deployment?: {
    readonly sha?: string;
    readonly ref?: string;
    readonly environment?: string;
    /** GitHub's own flag for a deployment that is short-lived, as a preview of a branch is. */
    readonly transient_environment?: boolean;
  };
  readonly repository?: {
    readonly full_name?: string;
    readonly default_branch?: string;
  };
}

/** A successful deployment worth checking. */
export interface Deployment {
  /** The live site, or a preview of a branch or pull request. */
  readonly environment: 'production' | 'preview';
  /** The name of the deployment environment as GitHub has it (`production`, `prd_foo`, `Preview`). */
  readonly name: string;
  readonly repo: string;
  readonly sha: string | null;
  /** The address the deployment says it can be reached at, when it says. */
  readonly url: string | null;
}

/** What a run of one site came to. */
export interface SiteOutcome {
  readonly host: string;
  /** Why nothing was checked, when that is so. */
  readonly skipped?: 'recent' | 'unreachable';
  /** True when the run found what the previous one did, under the same rules. */
  readonly unchanged?: boolean;
  readonly changes?: Changes;
  /** What the site has wrong now, under the rules of the run. */
  readonly findings?: readonly StoredFinding[];
  /** The checks that did not finish this time (they timed out). */
  readonly notRun?: readonly string[];
  /** The address that was checked. */
  readonly url?: string;
}

/** A run as stored, as {@link latestRuns} returns it. */
type StoredRun = Awaited<ReturnType<SuiteRepository['latestRuns']>>[number];

/** What the runs can be given in place of the real thing, for tests. */
export interface Deps {
  /** Scans a site and says what it found; throws when it cannot be scanned. */
  readonly run?: (url: string) => Promise<SuiteRun>;
  readonly now?: () => Date;
  /** The levels of the rules to apply; the recommended rules when not given. */
  readonly levels?: ReadonlyMap<string, Level>;
  /** Told as checks begin and end, for the live dashboard and notifications. */
  readonly live?: Live;
  /** What the Cloudflare plan allows; the Free plan's when not given. */
  readonly limits?: Limits;
  /** Check even a site that was checked a moment ago (its rules changed). */
  readonly force?: boolean;
  /** How the run started, kept with it; a deployment, or a config change when forced. */
  readonly kind?: SuiteRunKind;
}

/** Stands in for the scanner where none is given: a site cannot be scanned. */
const noScanner = async (): Promise<SuiteRun> => {
  throw new Error('No scanner is available.');
};

/** Checks the sites of a deployment and stores what each run found. */
export class DeploymentRunner {
  readonly #suite: SuiteRepository;
  readonly #domains: DomainRepository;
  readonly #runBuilder: SuiteRunBuilder;
  readonly #rules: RuleEngine;
  readonly #differ: FindingDiffer;
  readonly #report: RunReportWriter;
  readonly #limits: PlanLimits;
  readonly #addresses: SiteAddressParser;
  readonly #defaultLevels: ReadonlyMap<string, Level>;

  /**
   * Make the runner.
   *
   * @param suite - the stored runs
   * @param domains - the person's sites
   * @param runBuilder - counts and trims what a scan found
   * @param config - resolves the rules of a site
   * @param rules - applies the levels of the rules
   * @param differ - tells what changed between two runs
   * @param report - counts findings
   * @param limits - batches the sites
   * @param addresses - tells which addresses can be a site
   */
  public constructor(
    suite: SuiteRepository,
    domains: DomainRepository,
    runBuilder: SuiteRunBuilder,
    config: SuiteConfig,
    rules: RuleEngine,
    differ: FindingDiffer,
    report: RunReportWriter,
    limits: PlanLimits,
    addresses: SiteAddressParser,
  ) {
    this.#suite = suite;
    this.#domains = domains;
    this.#runBuilder = runBuilder;
    this.#rules = rules;
    this.#differ = differ;
    this.#report = report;
    this.#limits = limits;
    this.#addresses = addresses;
    this.#defaultLevels = config.resolveRules(null, 'production').levels;
  }

  /**
   * The address a delivery says the deployment can be reached at: its
   * `environment_url`, when that is the address of a site. The `target_url` is
   * never used: it is where the deployment's log is, not the site.
   *
   * @param delivery - the delivery
   * @returns the address, or null
   */
  #reachableAt(delivery: Readonly<DeploymentStatus>): string | null {
    const given = delivery.deployment_status?.environment_url;
    if (!given || !this.#addresses.parse(given).ok) {
      return null;
    }
    try {
      const url = new URL(given);
      return url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  /**
   * What a `deployment_status` delivery is: null unless it reports a success.
   * It is a preview when GitHub marks the deployment as short-lived or the
   * environment is named like one, and the live site otherwise.
   *
   * @param delivery - the delivery
   * @returns the deployment, or null
   */
  public classifyDeployment(
    delivery: Readonly<DeploymentStatus>,
  ): Deployment | null {
    const repo = delivery.repository?.full_name;
    if (delivery.deployment_status?.state !== 'success' || !repo) {
      return null;
    }
    const name =
      delivery.deployment_status.environment ??
      delivery.deployment?.environment ??
      '';
    const preview =
      delivery.deployment?.transient_environment === true || PREVIEW.test(name);
    return {
      environment: preview ? 'preview' : 'production',
      name,
      repo,
      sha: delivery.deployment?.sha ?? null,
      url: this.#reachableAt(delivery),
    };
  }

  /**
   * Check one site and store the run. The findings of a check the scanner could
   * not run this time are those of the previous run.
   *
   * @param userId - the person
   * @param site - the site
   * @param deps - what the run can be given in place of the real thing
   * @param last - the previous run when the caller has read it
   * @returns what the run came to
   */
  public async checkSite(
    userId: number,
    site: Readonly<{ host: string; repo: string | null; sha: string | null }>,
    deps: Deps = {},
    last?: StoredRun | null,
  ): Promise<SiteOutcome> {
    const run = deps.run ?? noScanner;
    const now = deps.now ?? (() => new Date());
    const levels = deps.levels ?? this.#defaultLevels;
    const rules = await this.#rules.fingerprintOf(levels);
    const [latest] =
      last === undefined
        ? await this.#suite.latestRuns(userId, site.host, 1)
        : [];
    const previous = last === undefined ? latest : (last ?? undefined);
    const url = `https://${site.host}/`;
    const same = previous?.rules === rules;
    const where = { host: site.host, repo: site.repo };
    const before = previous ? this.#report.countsOf(previous.findings) : null;
    await deps.live?.started(userId, where, now().toISOString());
    const result = await (async () => run(url))().catch(
      async (error: unknown) => {
        sink.error('suite run failed', site.host, error);
        if (error instanceof SiteUnreachableError) {
          await this.#suite.markTried(userId, site.host, now().toISOString());
        }
        await deps.live?.finished(userId, where, {
          before,
          after: null,
          at: now().toISOString(),
          ...(error instanceof SiteUnreachableError ? {} : { failed: true }),
        });
      },
    );
    if (!result) {
      return { host: site.host, skipped: 'unreachable' };
    }
    const carried =
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a first run has no previous result, and the guard keeps that path from reading one
      same && previous
        ? previous.findings.filter(
            (found) =>
              result.skipped.includes(found.id) && levels.has(found.id),
          )
        : [];
    const findings = [
      ...this.#differ.findingsOf(
        this.#rules.applyLevels(result.checks, levels),
      ),
      ...carried,
    ];
    const unchanged = same && previous.hash === result.hash;
    const kept = this.#runBuilder.restrictRun(result, new Set(levels.keys()));
    await this.#suite.recordRun(
      {
        userId,
        host: site.host,
        repo: site.repo,
        sha: site.sha,
        status: result.status,
        hash: result.hash,
        rules,
        findings,
        kind: deps.kind ?? (deps.force ? 'config' : 'deployment'),
        counts: kept.counts,
        outcomes: kept.outcomes,
      },
      now().toISOString(),
    );
    await deps.live?.finished(userId, where, {
      before,
      after: this.#report.countsOf(findings),
      at: now().toISOString(),
    });
    return {
      host: site.host,
      unchanged,
      changes: this.#differ.diffFindings(previous?.findings ?? [], findings),
      findings,
      notRun: result.skipped.filter((id) => levels.has(id)),
      url,
    };
  }

  /**
   * Check each site of the repository and store what was found.
   *
   * @param userId - the person
   * @param deployed - the repository and commit
   * @param deps - what the runs can be given in place of the real thing
   * @returns what each site's run came to
   */
  public async checkDeployment(
    userId: number,
    deployed: Readonly<{ repo: string; sha: string | null }>,
    deps: Deps = {},
  ): Promise<SiteOutcome[]> {
    const limits = deps.limits ?? FREE_LIMITS;
    const domains = await this.#domains.listDomainsOfRepo(
      userId,
      deployed.repo,
    );
    const sites = domains.slice(0, limits.maxSites);
    return this.#limits.inBatches(
      sites,
      limits.concurrency,
      async (site): Promise<SiteOutcome> => {
        const [previous] = await this.#suite.latestRuns(userId, site.host, 1);
        if (
          !deps.force &&
          deployed.sha !== null &&
          previous?.sha === deployed.sha
        ) {
          return { host: site.host, skipped: 'recent' };
        }
        return this.checkSite(
          userId,
          { host: site.host, repo: deployed.repo, sha: deployed.sha },
          deps,
          previous ?? null,
        );
      },
    );
  }
}
