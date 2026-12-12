/**
 * @packageDocumentation
 *
 * The overview of every site a person can see, grouped by repository: the
 * sites' standing, their last deployment and the issues open for them.
 *
 * This is a read model, an exception to the rule that a module reads only its
 * own tables and a workflow reads none. It joins `domains`, `suite_runs`,
 * `suite_check_issues` and `user_repositories` in the same queries as before,
 * unchanged, because the sites a person sees cannot be listed without a schema
 * change. It is listed in the pull request for follow-up.
 */

import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';

import {
  domains,
  suiteCheckIssues,
  suiteRuns,
  userRepositories,
} from '@/domain/db/schema';
import { AccessWindow } from '@/domain/modules/repositories';
import { SiteStanding } from '@/domain/modules/domains';
import type { SiteState } from '@/domain/modules/domains';
import type { Database } from '@/lib/cloudflare';

const accessWindow = new AccessWindow();
const siteStanding = new SiteStanding();

/** Orders repository names as `localeCompare` does, without a collator per call. */
const collator = new Intl.Collator();

/** One site of the overview. */
export interface SiteStatus {
  readonly id: string;
  readonly host: string;
  readonly state: SiteState;
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
  /** When the last check ended; null before the first. */
  readonly checked_at: string | null;
  /** When the site was last deployed (a deployment run), null when none is known. */
  readonly deployed_at: string | null;
  /** The commit of that deployment, null when none is known. */
  readonly sha: string | null;
  /** Whether the person added it themselves: only then is its page theirs to open. */
  readonly mine: boolean;
}

/** The sites of one repository, or the ones added by hand when `repo` is null. */
export interface RepoStatus {
  readonly repo: string | null;
  readonly sites: readonly SiteStatus[];
  /** How many GitHub issues Plumbline has open for the repository's checks. */
  readonly open_issues: number;
}

/** How many values one query binds at most (D1 allows 100; one is kept for the owner). */
const BATCH = 80;

/** `items` in groups of at most {@link BATCH}. */
function inBatches<T>(items: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(items.length / BATCH) }, (_, group) =>
    items.slice(group * BATCH, (group + 1) * BATCH),
  );
}

/** The last deployment of a site: when, and which commit. */
interface Deployment {
  readonly at: string;
  readonly sha: string | null;
}

/**
 * The last deployment run of each site, keyed `owner/host`. One query for each
 * owner and group of hosts: the run is found by the newest id of the owner's
 * runs of the host (the `idx_suite_runs_host` index), and no run is read twice.
 */
async function deploymentsOf(
  db: Database,
  sites: readonly { owner: number; host: string }[],
): Promise<Map<string, Deployment>> {
  const queries = [...Map.groupBy(sites, (site) => site.owner)].flatMap(
    ([owner, ownerSites]) =>
      inBatches([...new Set(ownerSites.map((site) => site.host))]).map(
        (group) => ({ owner, group }),
      ),
  );
  return queries.reduce(async (previous, { owner, group }) => {
    const found = await previous;
    const rows = await db
      .select({
        host: suiteRuns.host,
        sha: suiteRuns.sha,
        ran_at: suiteRuns.ran_at,
      })
      .from(suiteRuns)
      .where(
        and(
          eq(suiteRuns.user_id, owner),
          inArray(suiteRuns.host, group),
          sql`
              ${suiteRuns.id} = (
                            select max(r.id) from suite_runs r
                            where r.user_id = ${suiteRuns.user_id}
                              and r.host = ${suiteRuns.host}
                              and r.kind = 'deployment')
            `,
        ),
      );
    return new Map<string, Deployment>(
      [
        [...found],
        rows.map((row): [string, Deployment] => [
          `${owner}/${row.host}`,
          { at: row.ran_at, sha: row.sha },
        ]),
      ].flat(),
    );
  }, Promise.resolve(new Map<string, Deployment>()));
}

/** How many issues are open for each of the repositories, in one query for each group. */
async function openIssuesOf(
  db: Database,
  repos: readonly string[],
): Promise<Map<string, number>> {
  return inBatches(repos).reduce(async (previous, group) => {
    const counts = await previous;
    const rows = await db
      .select({ repo: suiteCheckIssues.repo, total: sql<number>`count(*)` })
      .from(suiteCheckIssues)
      .where(
        and(
          inArray(suiteCheckIssues.repo, group),
          eq(suiteCheckIssues.state, 'open'),
        ),
      )
      .groupBy(suiteCheckIssues.repo);
    return new Map<string, number>(
      [
        [...counts],
        rows.map((row): [string, number] => [row.repo, row.total]),
      ].flat(),
    );
  }, Promise.resolve(new Map<string, number>()));
}

/** Reads the overview of a person's sites through one database. */
export class SiteOverview {
  readonly #db: Database;

  /**
   * Make the read model.
   *
   * @param db - the database the sites, runs and issues are read from
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Every site the person can see grouped by repository, the ones added by hand
   * last: the ones they added, and every site of the repositories GitHub let
   * them see when they last signed in (see `access.ts`). With `only`, just that
   * repository (a page about one repository must not read every site of the
   * account to show one).
   */
  public async of(
    userId: number,
    now = Date.now(),
    only?: string,
  ): Promise<RepoStatus[]> {
    const rows = await this.#db
      .select({
        id: domains.id,
        owner: domains.user_id,
        host: domains.host,
        repo: domains.repo,
        checked_at: domains.checked_at,
        checking_since: domains.checking_since,
        errors: domains.errors,
        warnings: domains.warnings,
        hints: domains.hints,
        reachable: domains.reachable,
      })
      .from(domains)
      .where(
        and(
          only === undefined ? undefined : eq(domains.repo, only),
          or(
            eq(domains.user_id, userId),
            inArray(
              domains.repo,
              this.#db
                .select({ repo: userRepositories.repo })
                .from(userRepositories)
                .where(
                  and(
                    eq(userRepositories.user_id, userId),
                    sql`${userRepositories.granted_at} > ${accessWindow.cutoffOf(now)}`,
                  ),
                ),
            ),
          ),
        ),
      )
      .orderBy(asc(domains.created_at), asc(domains.id));
    const [deployments, issues] = await Promise.all([
      deploymentsOf(
        this.#db,
        rows.map((row) => ({ owner: row.owner, host: row.host })),
      ),
      openIssuesOf(this.#db, [
        ...new Set(
          rows.flatMap((row) => (row.repo === null ? [] : [row.repo])),
        ),
      ]),
    ]);
    const byRepo = Map.groupBy(
      rows.map((row) => {
        const deployed = deployments.get(`${row.owner}/${row.host}`);
        const site: SiteStatus = {
          id: row.id,
          host: row.host,
          state: siteStanding.stateOf(row, now),
          errors: row.errors ?? 0,
          warnings: row.warnings ?? 0,
          hints: row.hints ?? 0,
          checked_at: row.checked_at === '' ? null : row.checked_at,
          deployed_at: deployed?.at ?? null,
          sha: deployed?.sha ?? null,
          mine: row.owner === userId,
        };
        return { repo: row.repo, site };
      }),
      (entry) => entry.repo,
    );
    return Array.from(byRepo, ([repo, entries]) => ({
      repo,
      sites: entries.map((entry) => entry.site),
      open_issues: repo === null ? 0 : (issues.get(repo) ?? 0),
    })).toSorted((a, b) => {
      if (a.repo === null) {
        return 1;
      }
      if (b.repo === null) {
        return -1;
      }
      return collator.compare(a.repo, b.repo);
    });
  }
}
