/**
 * @packageDocumentation
 *
 * Repository for the `domains` table: the sites a person keeps an eye on, and
 * which checks they chose for each. Every query is scoped by the owner, so one
 * person can never read or change another's domain by guessing its id.
 */

import { and, asc, count, eq, inArray, isNotNull } from 'drizzle-orm';

import { domains } from './schema';
import { SiteStanding } from './standing';
import type { Counts, SiteState } from './standing';
import type { Database } from '@/lib/cloudflare';

const siteStanding = new SiteStanding();

/** A domain row as stored (`checks` is still JSON text). */
type DomainRow = typeof domains.$inferSelect;

/**
 * Where a site came from. Only `manual` is safe from pruning: the others are
 * dropped when the place they came from stops listing them.
 */
export type SiteSource = 'manual' | 'config' | 'deployment' | 'fallback';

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

/** The sources a stored value may hold besides manual. */
const STORED_SOURCES: readonly SiteSource[] = [
  'config',
  'deployment',
  'fallback',
];

/** The origin of a domain added by hand. */
const MANUAL_ORIGIN: SiteOrigin = { source: 'manual' };

/** What found a site: the source, and for a deployment the environment that reported it. */
export interface SiteOrigin {
  readonly source: SiteSource;
  readonly environment?: string | null;
}

/** A domain with its chosen checks read out of the JSON column. */
export interface Domain {
  readonly id: string;
  readonly user_id: number;
  readonly host: string;
  /** The ids of the checks chosen for the domain, or null for every check. */
  readonly checks: readonly string[] | null;
  /** `owner/name` of the repository the domain was found in; null when added by hand. */
  readonly repo: string | null;
  /** Where the site came from; only a `manual` site is never dropped by a sync. */
  readonly source: SiteSource;
  /** The environment that reported a `deployment` site; null for the others. */
  readonly environment: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

/** How many domains one person may keep. */
export const MAX_DOMAINS = 50;

/** Current time as an ISO-8601 string (the format every timestamp column uses). */
function now(): string {
  return new Date().toISOString();
}

/** The chosen checks in a row: a list of strings, or null for all (anything unreadable counts as all). */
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

/** How many repositories are removed per query (D1 allows 100 bound values). */
const REMOVE_BATCH = 50;

/** Reads and writes domains rows through one database. */
export class DomainRepository {
  readonly #rows = new DomainRows();
  constructor(private readonly db: Database) {}

  /** The person's domains, oldest first. */
  async listDomains(userId: number): Promise<Domain[]> {
    const rows = await this.db
      .select()
      .from(domains)
      .where(eq(domains.user_id, userId))
      .orderBy(asc(domains.created_at), asc(domains.id));
    return rows.map((row) => this.#rows.domainOf(row));
  }

  /** How many domains the person keeps. */
  async countDomains(userId: number): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(domains)
      .where(eq(domains.user_id, userId));
    return row?.total ?? 0;
  }

  /** One of the person's domains by id, or undefined when they have none with it. */
  async getDomain(userId: number, id: string): Promise<Domain | undefined> {
    const [row] = await this.db
      .select()
      .from(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.id, id)))
      .limit(1);
    return row ? this.#rows.domainOf(row) : undefined;
  }

  /** One of the person's domains by host, or undefined. */
  async findDomainByHost(
    userId: number,
    host: string,
  ): Promise<Domain | undefined> {
    const [row] = await this.db
      .select()
      .from(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)))
      .limit(1);
    return row ? this.#rows.domainOf(row) : undefined;
  }

  /** The person's domains that were found in the repository `owner/name`. */
  async listDomainsOfRepo(userId: number, repo: string): Promise<Domain[]> {
    const rows = await this.db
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
   */
  async addDomain(
    userId: number,
    host: string,
    repo: string | null = null,
    origin: SiteOrigin = MANUAL_ORIGIN,
  ): Promise<{ readonly domain: Domain; readonly created: boolean }> {
    const timestamp = now();
    const environment =
      origin.source === 'deployment' ? (origin.environment ?? null) : null;
    const [row] = await this.db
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
    // A domain added by hand that a repository turns out to serve learns its
    // repository, and one found in this repository takes the better source.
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
    const [changed] = await this.db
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
   * Choose which checks run for one of the person's domains (null for every
   * check). The updated domain, or undefined when they have none with that id.
   */
  async setDomainChecks(
    userId: number,
    id: string,
    checks: readonly string[] | null,
  ): Promise<Domain | undefined> {
    const [row] = await this.db
      .update(domains)
      .set({
        checks: checks === null ? null : JSON.stringify(checks),
        updated_at: now(),
      })
      .where(and(eq(domains.user_id, userId), eq(domains.id, id)))
      .returning();
    return row ? this.#rows.domainOf(row) : undefined;
  }

  /** Remove one of the person's domains. True when there was one to remove. */
  async deleteDomain(userId: number, id: string): Promise<boolean> {
    const removed = await this.db
      .delete(domains)
      .where(and(eq(domains.user_id, userId), eq(domains.id, id)))
      .returning({ id: domains.id });
    return removed.length > 0;
  }

  /**
   * Remove some of the person's sites by id, the way a site is removed
   * everywhere else: only the site goes. The runs and issues already recorded
   * stay, and the issues of a site the repository no longer deploys are closed
   * by the next run. Returns how many were removed.
   */
  async deleteSites(userId: number, ids: readonly string[]): Promise<number> {
    const batches = Array.from(
      { length: Math.ceil(ids.length / REMOVE_BATCH) },
      (_, batch) => ids.slice(batch * REMOVE_BATCH, (batch + 1) * REMOVE_BATCH),
    );
    return batches.reduce(async (removed, batch) => {
      const gone = await this.db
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
   * issues already recorded are kept. Returns the repositories whose sites were
   * removed.
   */
  async removeSitesOfMissingRepos(
    userId: number,
    present: ReadonlySet<string>,
  ): Promise<string[]> {
    const rows = await this.db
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
      await this.db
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
   */
  async markCheckedAt(userId: number, host: string, at: string): Promise<void> {
    await this.db
      .update(domains)
      .set({ checked_at: at })
      .where(and(eq(domains.user_id, userId), eq(domains.host, host)));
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

  /** Stop the repository's sites showing as checking: a check that was running will be discarded. */
  async stopChecking(repo: string): Promise<void> {
    await this.db
      .update(domains)
      .set({ checking_since: null })
      .where(eq(domains.repo, repo));
  }

  /**
   * How each site of a repository stands, from the columns the last checks left
   * on `domains`, through `idx_domains_repo`, so only those sites are read.
   */
  async standingsOfRepo(
    repo: string,
    atMs = Date.now(),
  ): Promise<{ state: SiteState; errors: number; warnings: number }[]> {
    const rows = await this.db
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

/** Turns a domain row into a domain. */
export class DomainRows {
  /** A row as the rest of the app sees it. */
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
    // Named one by one: what the last server check found is the dashboard's
    // business and is not part of a domain as the app and the API show it.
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
