/**
 * @packageDocumentation
 *
 * The store of the `domains` table: the sites a person keeps an eye on, and
 * which checks they chose for each. Every query is scoped by the owner, so
 * one person can never read or change another's domain by guessing its id.
 * It is also the one place that adds and drops sites; the rules for which
 * sites a repository should have live in the sites module.
 */

import { and, asc, count, eq, inArray, isNotNull } from 'drizzle-orm';

import { SiteStanding } from './model';
import { domains } from './schema';
import type {
  Counts,
  Domain,
  SiteOrigin,
  SiteSource,
  SiteState,
} from './model';
import type { Database } from '@/lib/cloudflare';

/** Works out how a site stands, for the standings of a repository. */
const siteStanding = new SiteStanding();

/** A domain row as stored, where `checks` is still JSON text. */
type DomainRow = typeof domains.$inferSelect;

/**
 * How much a source is trusted when two find the same site: a deployment is
 * proof the site is live, the file declares it, the Wrangler routes and the
 * Website field only suggest it, and a person's own choice beats them all.
 */
const SOURCE_RANK: Readonly<Record<SiteSource, number>> = {
  fallback: 0,
  config: 1,
  deployment: 2,
  manual: 3,
};

/** The sources a stored value may hold besides manual; anything else reads as manual. */
const STORED_SOURCES: readonly SiteSource[] = [
  'config',
  'deployment',
  'fallback',
];

/** The origin of a domain added by hand. */
const MANUAL_ORIGIN: SiteOrigin = { source: 'manual' };

/**
 * The current time.
 *
 * @returns an ISO-8601 string, the format every timestamp column uses
 */
function now(): string {
  return new Date().toISOString();
}

/**
 * The chosen checks in a row.
 *
 * @param text - the JSON text of the `checks` column, or null
 * @returns a list of check ids, or null for all; anything unreadable counts as all
 */
function checksOf(text: string | null): readonly string[] | null {
  if (text === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) &&
      value.every((id): id is string => typeof id === 'string')
      ? value
      : null;
  } catch {
    return null;
  }
}

/** How many repositories or sites are removed per query, because D1 allows 100 bound values. */
const REMOVE_BATCH = 50;

/**
 * Reads and writes the `domains` rows of every person through one database.
 * Each method takes the owner's id and filters by it.
 */
export class DomainRepository {
  readonly #db: Database;
  readonly #rows = new DomainRows();

  /**
   * Make the store.
   *
   * @param db - the database the `domains` table is in
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * The person's domains.
   *
   * @param userId - the owner's id
   * @returns their domains, oldest first
   */
  public async listDomains(userId: number): Promise<Domain[]> {
    const rows = await this.#db
      .select()
      .from(domains)
      .where(eq(domains.user_id, userId))
      .orderBy(asc(domains.created_at), asc(domains.id));
    return rows.map((row) => this.#rows.domainOf(row));
  }

  /**
   * How many domains the person keeps.
   *
   * @param userId - the owner's id
   * @returns the count
   */
  public async countDomains(userId: number): Promise<number> {
    const [row] = await this.#db
      .select({ total: count() })
      .from(domains)
      .where(eq(domains.user_id, userId));
    return row?.total ?? 0;
  }

  /**
   * One of the person's domains by id.
   *
   * @param userId - the owner's id
   * @param id - the domain's id
   * @returns the domain, or undefined when they have none with it
   */
  public async getDomain(
    userId: number,
    id: string,
  ): Promise<Domain | undefined> {
    const [row] = await this.#db
      .select()
      .from(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.id, id)))
      .limit(1);
    return row ? this.#rows.domainOf(row) : undefined;
  }

  /**
   * One of the person's domains by host.
   *
   * @param userId - the owner's id
   * @param host - the host name
   * @returns the domain, or undefined
   */
  public async findDomainByHost(
    userId: number,
    host: string,
  ): Promise<Domain | undefined> {
    const [row] = await this.#db
      .select()
      .from(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)))
      .limit(1);
    return row ? this.#rows.domainOf(row) : undefined;
  }

  /**
   * The person's domains that were found in a repository.
   *
   * @param userId - the owner's id
   * @param repo - the repository, as `owner/name`
   * @returns its domains, by host
   */
  public async listDomainsOfRepo(
    userId: number,
    repo: string,
  ): Promise<Domain[]> {
    const rows = await this.#db
      .select()
      .from(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.repo, repo)))
      .orderBy(asc(domains.host));
    return rows.map((row) => this.#rows.domainOf(row));
  }

  /**
   * Add a domain for the person, or return the one they already have for that
   * host (`created` says which). A new domain runs every check. `origin` says
   * what found it (a person, by default). A site that already exists keeps its
   * place on the dashboard, but learns its repository when it had none, and
   * takes a more trusted source over a less trusted one (a deployment's address
   * over a Wrangler route); a `manual` site stays manual.
   *
   * @param userId - the owner's id
   * @param host - the host name
   * @param repo - the repository it was found in, or null for one added by hand
   * @param origin - what found it
   * @returns the domain and whether it was newly created
   */
  public async addDomain(
    userId: number,
    host: string,
    repo: string | null = null,
    origin: SiteOrigin = MANUAL_ORIGIN,
  ): Promise<{ readonly domain: Domain; readonly created: boolean }> {
    const timestamp = now();
    const environment =
      origin.source === 'deployment' ? (origin.environment ?? null) : null;
    const [row] = await this.#db
      .insert(domains)
      .values({
        id: crypto.randomUUID(),
        user_id: userId,
        host,
        checks: null,
        repo,
        source: origin.source,
        environment,
        created_at: timestamp,
        updated_at: timestamp,
      })
      .onConflictDoNothing()
      .returning();
    if (row) {
      return { domain: this.#rows.domainOf(row), created: true };
    }
    const existing = await this.findDomainByHost(userId, host);
    if (!existing) {
      throw new Error('Saving the domain returned no row');
    }
    const learns = repo !== null && existing.repo === null;
    const sameRepo = existing.repo === null || existing.repo === repo;
    const upgrades =
      repo !== null &&
      sameRepo &&
      SOURCE_RANK[origin.source] > SOURCE_RANK[existing.source] &&
      existing.source !== 'manual';
    if (!learns && !upgrades) {
      return { domain: existing, created: false };
    }
    const [changed] = await this.#db
      .update(domains)
      .set({
        ...(learns ? { repo } : {}),
        ...(upgrades ? { source: origin.source, environment } : {}),
        updated_at: timestamp,
      })
      .where(and(eq(domains.user_id, userId), eq(domains.id, existing.id)))
      .returning();
    return {
      domain: changed ? this.#rows.domainOf(changed) : existing,
      created: false,
    };
  }

  /**
   * Choose which checks run for one of the person's domains.
   *
   * @param userId - the owner's id
   * @param id - the domain's id
   * @param checks - the check ids to run, or null for every check
   * @returns the updated domain, or undefined when they have none with that id
   */
  public async setDomainChecks(
    userId: number,
    id: string,
    checks: readonly string[] | null,
  ): Promise<Domain | undefined> {
    const [row] = await this.#db
      .update(domains)
      .set({
        checks: checks === null ? null : JSON.stringify(checks),
        updated_at: now(),
      })
      .where(and(eq(domains.user_id, userId), eq(domains.id, id)))
      .returning();
    return row ? this.#rows.domainOf(row) : undefined;
  }

  /**
   * Remove one of the person's domains.
   *
   * @param userId - the owner's id
   * @param id - the domain's id
   * @returns true when there was one to remove
   */
  public async deleteDomain(userId: number, id: string): Promise<boolean> {
    const removed = await this.#db
      .delete(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.id, id)))
      .returning({ id: domains.id });
    return removed.length > 0;
  }

  /**
   * Remove some of the person's sites by id, the way a site is removed
   * everywhere else: only the site goes. The runs and issues already recorded
   * stay, and the issues of a site the repository no longer deploys are closed
   * by the next run.
   *
   * @param userId - the owner's id
   * @param ids - the ids of the sites to remove
   * @returns how many were removed
   */
  public async deleteSites(
    userId: number,
    ids: readonly string[],
  ): Promise<number> {
    const batches = Array.from(
      { length: Math.ceil(ids.length / REMOVE_BATCH) },
      (_, batch) => ids.slice(batch * REMOVE_BATCH, (batch + 1) * REMOVE_BATCH),
    );
    return batches.reduce(async (removed, batch) => {
      const gone = await this.#db
        .delete(domains)
        .where(and(eq(domains.user_id, userId), inArray(domains.id, batch)))
        .returning({ id: domains.id });
      return (await removed) + gone.length;
    }, Promise.resolve(0));
  }

  /**
   * Removes the person's sites of repositories that are not in `present`: a
   * repository that was deleted, or taken out of the app, leaves its sites
   * behind otherwise. Sites added by hand (no repository) stay. The runs and
   * issues already recorded are kept.
   *
   * @param userId - the owner's id
   * @param present - the repositories that still exist
   * @returns the repositories whose sites were removed
   */
  public async removeSitesOfMissingRepos(
    userId: number,
    present: ReadonlySet<string>,
  ): Promise<string[]> {
    const rows = await this.#db
      .selectDistinct({ repo: domains.repo })
      .from(domains)
      .where(and(eq(domains.user_id, userId), isNotNull(domains.repo)));
    const missing = rows
      .map((row) => row.repo)
      .filter((repo): repo is string => repo !== null && !present.has(repo));
    const batches = Array.from(
      { length: Math.ceil(missing.length / REMOVE_BATCH) },
      (_, batch) =>
        missing.slice(batch * REMOVE_BATCH, (batch + 1) * REMOVE_BATCH),
    );
    await batches.reduce(async (previous, batch) => {
      await previous;
      await this.#db
        .delete(domains)
        .where(and(eq(domains.user_id, userId), inArray(domains.repo, batch)));
    }, Promise.resolve());
    return missing;
  }

  /**
   * Notes the time a site was last checked or tried, so the scheduled re-check
   * can find the sites that are due without reading every stored run, and
   * waits its turn for a site that did not answer instead of trying it again
   * every ten minutes.
   *
   * @param userId - the owner's id
   * @param host - the site's host
   * @param at - the time, as an ISO timestamp
   */
  public async markCheckedAt(
    userId: number,
    host: string,
    at: string,
  ): Promise<void> {
    await this.#db
      .update(domains)
      .set({ checked_at: at })
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /**
   * Say that a check of the site began.
   *
   * @param userId - the owner's id
   * @param host - the site's host
   * @param at - when it began, as an ISO timestamp
   */
  public async markChecking(
    userId: number,
    host: string,
    at: string,
  ): Promise<void> {
    await this.#db
      .update(domains)
      .set({ checking_since: at })
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /**
   * Say that a check ended: what it found, or that the site did not answer.
   *
   * @param userId - the owner's id
   * @param host - the site's host
   * @param result - the counts it found, or null when the site did not answer
   */
  public async markChecked(
    userId: number,
    host: string,
    result: Readonly<{ counts: Counts | null; at: string }>,
  ): Promise<void> {
    await this.#db
      .update(domains)
      .set(
        result.counts
          ? { checking_since: null, reachable: 1, ...result.counts }
          : { checking_since: null, reachable: 0 },
      )
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /**
   * A check broke before it could say anything about the site: it stops
   * running and everything else stays as it was.
   *
   * @param userId - the owner's id
   * @param host - the site's host
   */
  public async markCheckFailed(userId: number, host: string): Promise<void> {
    await this.#db
      .update(domains)
      .set({ checking_since: null })
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
  }

  /**
   * Stop the repository's sites showing as checking, so a check that was
   * running will be discarded.
   *
   * @param repo - the repository, as `owner/name`
   */
  public async stopChecking(repo: string): Promise<void> {
    await this.#db
      .update(domains)
      .set({ checking_since: null })
      .where(eq(domains.repo, repo));
  }

  /**
   * How each site of a repository stands, from the columns the last checks left
   * on `domains`, through `idx_domains_repo`, so only those sites are read.
   *
   * @param repo - the repository, as `owner/name`
   * @param atMs - the time to judge a running check by, in milliseconds
   * @returns the state and finding counts of each of its sites
   */
  public async standingsOfRepo(
    repo: string,
    atMs = Date.now(),
  ): Promise<{ state: SiteState; errors: number; warnings: number }[]> {
    const rows = await this.#db
      .select({
        checking_since: domains.checking_since,
        errors: domains.errors,
        warnings: domains.warnings,
        reachable: domains.reachable,
      })
      .from(domains)
      .where(eq(domains.repo, repo));
    return rows.map((row) => ({
      state: siteStanding.stateOf(row, atMs),
      errors: row.errors ?? 0,
      warnings: row.warnings ?? 0,
    }));
  }
}

/** Turns a stored domain row into a {@link Domain}, reading the JSON of its chosen checks. */
export class DomainRows {
  /**
   * A row as the rest of the app sees it. The columns are named one by one:
   * what the last server check found is the dashboard's business and is not
   * part of a domain as the app and the API show it.
   *
   * @param row - the stored row
   * @returns the domain
   */
  public domainOf(
    row: Readonly<
      Pick<
        DomainRow,
        | 'id'
        | 'user_id'
        | 'host'
        | 'checks'
        | 'repo'
        | 'source'
        | 'environment'
        | 'created_at'
        | 'updated_at'
      >
    >,
  ): Domain {
    return {
      id: row.id,
      user_id: row.user_id,
      host: row.host,
      checks: checksOf(row.checks),
      repo: row.repo,
      source:
        STORED_SOURCES.find((source) => source === row.source) ?? 'manual',
      environment: row.environment,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
