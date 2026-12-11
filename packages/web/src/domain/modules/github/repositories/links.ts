/**
 * @packageDocumentation
 *
 * Repository for the GitHub tables: which GitHub account a person connected,
 * the installations of the app they own, and the repositories found in them.
 * Every read is scoped by the owner, so one person never sees another's.
 */

import { and, asc, eq, inArray, lt } from 'drizzle-orm';

import { users } from '@/domain/db/schema';
import { githubInstallations, githubLinks, githubRepos } from '../schema';
import type { Database } from '@/domain/db';
import type { User } from '@/domain/modules/identity';

/** The GitHub account a person connected. */
export type GitHubLink = typeof githubLinks.$inferSelect;

/** An installation of the app. */
export type Installation = typeof githubInstallations.$inferSelect;

/** A repository of an installation, with its hosts read out of the JSON column. */
export interface StoredRepo {
  readonly installation_id: number;
  readonly full_name: string;
  readonly default_branch: string;
  /** The hosts the repository is deployed on; empty when it is not a web application. */
  readonly hosts: readonly string[];
  readonly analysed_at: string;
}

/** The hosts in a stored JSON array (anything unreadable counts as none). */
function hostsOf(text: string): readonly string[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) && value.every((h) => typeof h === 'string')
      ? value
      : [];
  } catch {
    return [];
  }
}

/** What the analysis of one repository found. */
export interface AnalysedRepo {
  readonly full_name: string;
  readonly default_branch: string;
  readonly hosts: readonly string[];
}

/** How many repositories are forgotten per query (D1 binds at most 100 values). */
const FORGET_BATCH = 50;

/** Reads and writes github rows through one database. */
export class GithubRepository {
  constructor(private readonly db: Database) {}

  /** The person's connected GitHub account, or undefined. */
  async getLink(userId: number): Promise<GitHubLink | undefined> {
    const [row] = await this.db
      .select()
      .from(githubLinks)
      .where(eq(githubLinks.user_id, userId))
      .limit(1);
    return row;
  }

  /** The person a GitHub account is linked to, or undefined when it is linked to no one. */
  async linkedUser(githubId: number): Promise<User | undefined> {
    const [row] = await this.db
      .select({ user: users })
      .from(githubLinks)
      .innerJoin(users, eq(users.id, githubLinks.user_id))
      .where(eq(githubLinks.github_id, githubId))
      .limit(1);
    return row?.user;
  }

  /**
   * Connect a GitHub account to a person. False, and nothing changes, when the
   * account is already connected to someone else.
   */
  async linkAccount(
    userId: number,
    account: Readonly<{ id: number; login: string }>,
    timestamp = new Date().toISOString(),
  ): Promise<boolean> {
    const [owner] = await this.db
      .select({ user_id: githubLinks.user_id })
      .from(githubLinks)
      .where(eq(githubLinks.github_id, account.id))
      .limit(1);
    if (owner && owner.user_id !== userId) {
      return false;
    }
    await this.db
      .insert(githubLinks)
      .values({
        user_id: userId,
        github_id: account.id,
        login: account.login,
        created_at: timestamp,
        updated_at: timestamp,
      })
      .onConflictDoUpdate({
        target: githubLinks.user_id,
        set: {
          github_id: account.id,
          login: account.login,
          updated_at: timestamp,
        },
      });
    return true;
  }

  /** Disconnect the person's GitHub account, with its installations and repositories. */
  async unlinkAccount(userId: number): Promise<void> {
    await this.db.delete(githubRepos).where(eq(githubRepos.user_id, userId));
    await this.db
      .delete(githubInstallations)
      .where(eq(githubInstallations.user_id, userId));
    await this.db.delete(githubLinks).where(eq(githubLinks.user_id, userId));
  }

  /** The installations a person owns, oldest first. */
  async listInstallations(userId: number): Promise<Installation[]> {
    return this.db
      .select()
      .from(githubInstallations)
      .where(eq(githubInstallations.user_id, userId))
      .orderBy(asc(githubInstallations.created_at));
  }

  /** The owner of an installation, or undefined when none of our people has linked it. */
  async ownerOfInstallation(
    installationId: number,
  ): Promise<number | undefined> {
    const [row] = await this.db
      .select({ user_id: githubInstallations.user_id })
      .from(githubInstallations)
      .where(eq(githubInstallations.installation_id, installationId))
      .limit(1);
    return row?.user_id;
  }

  /** Record an installation as the person's. Not changed when another person already owns it. */
  async saveInstallation(
    userId: number,
    installationId: number,
    accountLogin: string,
    timestamp = new Date().toISOString(),
  ): Promise<boolean> {
    const owner = await this.ownerOfInstallation(installationId);
    if (owner !== undefined && owner !== userId) {
      return false;
    }
    await this.db
      .insert(githubInstallations)
      .values({
        installation_id: installationId,
        user_id: userId,
        account_login: accountLogin,
        created_at: timestamp,
        updated_at: timestamp,
      })
      .onConflictDoUpdate({
        target: githubInstallations.installation_id,
        set: { account_login: accountLogin, updated_at: timestamp },
      });
    return true;
  }

  /** Forget an installation and the repositories found in it. */
  async removeInstallation(installationId: number): Promise<void> {
    await this.db
      .delete(githubRepos)
      .where(eq(githubRepos.installation_id, installationId));
    await this.db
      .delete(githubInstallations)
      .where(eq(githubInstallations.installation_id, installationId));
  }

  /**
   * Store what was found in an installation's repositories. Repositories no
   * longer in `repos` are forgotten, so removing one from the installation
   * removes it here.
   */
  async saveRepos(
    userId: number,
    installationId: number,
    repos: readonly AnalysedRepo[],
    timestamp = new Date().toISOString(),
  ): Promise<void> {
    // D1 allows 100 bound values in a query, so the forgotten repositories are
    // found here and deleted in small groups, not with one long NOT IN list.
    const keep = new Set(repos.map((repo) => repo.full_name));
    const stored = await this.db
      .select({ full_name: githubRepos.full_name })
      .from(githubRepos)
      .where(eq(githubRepos.installation_id, installationId));
    const forgotten = stored
      .map((row) => row.full_name)
      .filter((name) => !keep.has(name));
    const batches = Array.from(
      { length: Math.ceil(forgotten.length / FORGET_BATCH) },
      (_, batch) =>
        forgotten.slice(batch * FORGET_BATCH, (batch + 1) * FORGET_BATCH),
    );
    await batches.reduce(async (previous, batch) => {
      await previous;
      await this.db
        .delete(githubRepos)
        .where(
          and(
            eq(githubRepos.installation_id, installationId),
            inArray(githubRepos.full_name, batch),
          ),
        );
    }, Promise.resolve());
    // eslint-disable-next-line functional/no-loop-statements -- the upserts run one after another, in the order of the repositories
    for (const repo of repos) {
      await this.db
        .insert(githubRepos)
        .values({
          installation_id: installationId,
          full_name: repo.full_name,
          user_id: userId,
          default_branch: repo.default_branch,
          hosts: JSON.stringify(repo.hosts),
          analysed_at: timestamp,
        })
        .onConflictDoUpdate({
          target: [githubRepos.installation_id, githubRepos.full_name],
          set: {
            user_id: userId,
            default_branch: repo.default_branch,
            hosts: JSON.stringify(repo.hosts),
            analysed_at: timestamp,
          },
        });
    }
  }

  /** The person's repositories, by name. */
  async listRepos(userId: number): Promise<StoredRepo[]> {
    const rows = await this.db
      .select()
      .from(githubRepos)
      .where(eq(githubRepos.user_id, userId))
      .orderBy(asc(githubRepos.full_name));
    return rows.map((row) => ({ ...row, hosts: hostsOf(row.hosts) }));
  }

  /** The repositories among the person's own installations: those whose switch they may flip. */
  async manageableRepos(userId: number): Promise<Set<string>> {
    const rows = await this.db
      .select({ repo: githubRepos.full_name })
      .from(githubRepos)
      .innerJoin(
        githubInstallations,
        eq(githubInstallations.installation_id, githubRepos.installation_id),
      )
      .where(eq(githubInstallations.user_id, userId));
    return new Set(rows.map((row) => row.repo));
  }

  /** The installation that holds the repository, or undefined when the app has not seen it. */
  async installationOfRepo(repo: string): Promise<number | undefined> {
    const [row] = await this.db
      .select({ installation_id: githubRepos.installation_id })
      .from(githubRepos)
      .where(eq(githubRepos.full_name, repo))
      .limit(1);
    return row?.installation_id;
  }

  /** The repositories among `names` the person has, for the dashboard to match domains to them. */
  async reposNamed(
    userId: number,
    names: readonly string[],
  ): Promise<string[]> {
    if (names.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({ full_name: githubRepos.full_name })
      .from(githubRepos)
      .where(
        and(
          eq(githubRepos.user_id, userId),
          inArray(githubRepos.full_name, [...names]),
        ),
      );
    return rows.map((row) => row.full_name);
  }

  /** The installation read longest ago, if that was before `before`. */
  async staleInstallation(before: string): Promise<Installation | undefined> {
    const [row] = await this.db
      .select()
      .from(githubInstallations)
      .where(lt(githubInstallations.updated_at, before))
      .orderBy(asc(githubInstallations.updated_at))
      .limit(1);
    return row;
  }

  /** Note that an installation was just read. */
  async touchInstallation(
    installationId: number,
    timestamp = new Date().toISOString(),
  ): Promise<void> {
    await this.db
      .update(githubInstallations)
      .set({ updated_at: timestamp })
      .where(eq(githubInstallations.installation_id, installationId));
  }
}
