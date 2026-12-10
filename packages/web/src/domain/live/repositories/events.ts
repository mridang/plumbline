/**
 * @packageDocumentation
 *
 * The live dashboard's tables: the log of what happened to a person's sites
 * (`live_events`, replayed to a browser that reconnects), and the overview of
 * every site read from `domains` alone, so it reads one table and no stored
 * runs.
 */

import { and, asc, eq, inArray, lt, or, sql } from 'drizzle-orm';

import { domains, suiteCheckIssues, suiteRuns } from '@/domain/db/schema';
import { liveEvents, userRepositories } from '../schema';
import { cutoffOf } from './access';
import type { Database } from '@/domain/db';

/** Orders repository names as `localeCompare` does, without a collator per call. */
const collator = new Intl.Collator();

/** How many events of one person are kept. */
export const KEEP_EVENTS = 200;

/** A check that began longer ago than this is taken to have died, in milliseconds. */
export const STALE_CHECK_MS = 5 * 60 * 1000;

/** What a check found, without the findings. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

/** How a site stands. */
export type SiteState =
  'running' | 'unchecked' | 'unreachable' | 'failing' | 'warning' | 'ok';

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

/** How a site stands, from what is stored about it. */
export function stateOf(
  row: Readonly<{
    checking_since: string | null;
    errors: number | null;
    warnings: number | null;
    reachable: number;
  }>,
  now: number,
): SiteState {
  if (
    row.checking_since !== null &&
    now - Date.parse(row.checking_since) < STALE_CHECK_MS
  ) {
    return 'running';
  }
  if (row.errors === null) {
    return row.reachable === 0 ? 'unreachable' : 'unchecked';
  }
  if (row.reachable === 0) {
    return 'unreachable';
  }
  if (row.errors > 0) {
    return 'failing';
  }
  return (row.warnings ?? 0) > 0 ? 'warning' : 'ok';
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

/** Reads and writes live rows through one database. */
export class LiveRepository {
  constructor(private readonly db: Database) {}

  /** Append an event to the person's log and return its position. */
  async appendEvent(
    userId: number,
    payload: unknown,
    at = new Date().toISOString(),
  ): Promise<number> {
    const [row] = await this.db
      .insert(liveEvents)
      .values({
        user_id: userId,
        payload: JSON.stringify(payload),
        created_at: at,
      })
      .returning({ id: liveEvents.id });
    const id = row?.id ?? 0;
    // Positions only grow, so everything older than the newest few is found by
    // its position: a range walk down the index, nothing counted or sorted.
    await this.db
      .delete(liveEvents)
      .where(
        and(
          eq(liveEvents.user_id, userId),
          lt(liveEvents.id, id - KEEP_EVENTS),
        ),
      );
    return id;
  }

  /** Say that a check of the site began. */
  async markChecking(userId: number, host: string, at: string): Promise<void> {
    await this.db
      .update(domains)
      .set({ checking_since: at })
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /** Say that a check ended: what it found, or that the site did not answer. */
  async markChecked(
    userId: number,
    host: string,
    result: Readonly<{ counts: Counts | null; at: string }>,
  ): Promise<void> {
    await this.db
      .update(domains)
      .set(
        result.counts
          ? { checking_since: null, reachable: 1, ...result.counts }
          : { checking_since: null, reachable: 0 },
      )
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /** A check broke before it could say anything about the site: it stops running and everything else stays as it was. */
  async markCheckFailed(userId: number, host: string): Promise<void> {
    await this.db
      .update(domains)
      .set({ checking_since: null })
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /**
   * The last deployment run of each site, keyed `owner/host`. One query for each
   * owner and group of hosts: the run is found by the newest id of the owner's
   * runs of the host (the `idx_suite_runs_host` index), and no run is read twice.
   */
  private async deploymentsOf(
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
      const rows = await this.db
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
  private async openIssuesOf(
    repos: readonly string[],
  ): Promise<Map<string, number>> {
    return inBatches(repos).reduce(async (previous, group) => {
      const counts = await previous;
      const rows = await this.db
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

  /**
   * Every site the person can see grouped by repository, the ones added by hand
   * last: the ones they added, and every site of the repositories GitHub let
   * them see when they last signed in (see `access.ts`). With `only`, just that
   * repository (a page about one repository must not read every site of the
   * account to show one).
   */
  async overviewOf(
    userId: number,
    now = Date.now(),
    only?: string,
  ): Promise<RepoStatus[]> {
    const rows = await this.db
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
              this.db
                .select({ repo: userRepositories.repo })
                .from(userRepositories)
                .where(
                  and(
                    eq(userRepositories.user_id, userId),
                    sql`${userRepositories.granted_at} > ${cutoffOf(now)}`,
                  ),
                ),
            ),
          ),
        ),
      )
      .orderBy(asc(domains.created_at), asc(domains.id));
    const [deployments, issues] = await Promise.all([
      this.deploymentsOf(
        rows.map((row) => ({ owner: row.owner, host: row.host })),
      ),
      this.openIssuesOf([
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
          state: stateOf(row, now),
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
