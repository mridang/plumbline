/**
 * @packageDocumentation
 *
 * The repositories whose checks a person turned off. While a repository is in
 * the table its deployment and push webhooks are discarded, the schedule skips
 * its sites and its issue events are ignored. Turning checks off also closes
 * the repository's open issues (see `suite/disable.ts`); this module only keeps
 * the flag. A repository's own `plumbline.yaml` can turn checks off too
 * (`enabled: false`); that is kept in its own table, since the file is its
 * source of truth, and a repository is off when either says so. Only the person
 * who installed the app for a repository may flip the switch.
 */

import { and, eq, inArray, or, sql } from 'drizzle-orm';

import { cutoffOf } from '@/domain/modules/live';

import { domains, userRepositories } from '@/domain/db/schema';
import {
  configDisabledRepos,
  disabledRepos,
  githubInstallations,
  githubRepos,
} from '../schema';
import type { SQL } from 'drizzle-orm';
import type { GithubRepository } from './links';
import type { Database } from '@/domain/db';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

/** Reads and writes disabled rows through one database. */
export class DisabledRepository {
  constructor(
    private readonly db: Database,
    private readonly github: GithubRepository,
  ) {}

  /**
   * Whether the person has a site in `repo` on their dashboard: one they added,
   * or one of a repository GitHub let them see (see `live/repositories/access.ts`). Only such a
   * repository can be switched, so nobody can fill the table with names.
   */
  async canSeeRepo(
    userId: number,
    repo: string,
    now = Date.now(),
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: domains.id })
      .from(domains)
      .where(
        and(
          eq(domains.repo, repo),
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
      .limit(1);
    return row !== undefined;
  }

  /** Whether a person turned the repository's checks off with the switch. */
  async isRepoSwitchedOff(repo: string): Promise<boolean> {
    const [row] = await this.db
      .select({ repo: disabledRepos.repo })
      .from(disabledRepos)
      .where(eq(disabledRepos.repo, repo))
      .limit(1);
    return row !== undefined;
  }

  /** Whether the repository's own `plumbline.yaml` turns its checks off. */
  async isRepoFileDisabled(repo: string): Promise<boolean> {
    const [row] = await this.db
      .select({ repo: configDisabledRepos.repo })
      .from(configDisabledRepos)
      .where(eq(configDisabledRepos.repo, repo))
      .limit(1);
    return row !== undefined;
  }

  /** Whether checks are turned off for the repository, by the switch or by its file: either one is enough. */
  async isRepoDisabled(repo: string): Promise<boolean> {
    return (
      (await this.isRepoSwitchedOff(repo)) ||
      (await this.isRepoFileDisabled(repo))
    );
  }

  /**
   * Whether the person may flip the repository's switch: they own the GitHub App
   * installation that covers it. Two reads by key (the repository's name, then
   * the installation).
   */
  async canManageRepo(userId: number, repo: string): Promise<boolean> {
    const installation = await this.github.installationOfRepo(repo);
    return (
      installation !== undefined &&
      (await this.github.ownerOfInstallation(installation)) === userId
    );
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

  /** The condition that a repository column names a repository the person has a site in, or one GitHub let them see. */
  private visibleTo(column: SQLiteColumn, userId: number, now: number): SQL {
    return or(
      inArray(
        column,
        this.db
          .select({ repo: domains.repo })
          .from(domains)
          .where(eq(domains.user_id, userId)),
      ),
      inArray(
        column,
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
    )!;
  }

  /**
   * Which of the repositories the person can see have their checks turned off,
   * by the switch or by their file. Anyone with access sees the flag, since it
   * belongs to the repository.
   */
  async disabledRepos(userId: number, now = Date.now()): Promise<Set<string>> {
    const [switched, byFile] = await Promise.all([
      this.db
        .select({ repo: disabledRepos.repo })
        .from(disabledRepos)
        .where(
          or(
            eq(disabledRepos.user_id, userId),
            this.visibleTo(disabledRepos.repo, userId, now),
          ),
        ),
      this.fileDisabledRepos(userId, now),
    ]);
    return new Set(switched.map((row) => row.repo)).union(byFile);
  }

  /** Which of the repositories the person can see have their checks turned off by their own `plumbline.yaml`. */
  async fileDisabledRepos(
    userId: number,
    now = Date.now(),
  ): Promise<Set<string>> {
    const rows = await this.db
      .select({ repo: configDisabledRepos.repo })
      .from(configDisabledRepos)
      .where(this.visibleTo(configDisabledRepos.repo, userId, now));
    return new Set(rows.map((row) => row.repo));
  }

  /** Note that the repository's file turns checks off; true when this is new (false when it was already noted). */
  async disableRepoByFile(
    repo: string,
    at = new Date().toISOString(),
  ): Promise<boolean> {
    const added = await this.db
      .insert(configDisabledRepos)
      .values({ repo, disabled_at: at })
      .onConflictDoNothing()
      .returning({ repo: configDisabledRepos.repo });
    return added.length > 0;
  }

  /** Note that the repository's file no longer turns checks off; false when it had not been noted. */
  async enableRepoByFile(repo: string): Promise<boolean> {
    const removed = await this.db
      .delete(configDisabledRepos)
      .where(eq(configDisabledRepos.repo, repo))
      .returning({ repo: configDisabledRepos.repo });
    return removed.length > 0;
  }

  /** Turn the repository's checks off; true when this changed anything (false when they already were). */
  async disableRepo(
    userId: number,
    repo: string,
    at = new Date().toISOString(),
  ): Promise<boolean> {
    const added = await this.db
      .insert(disabledRepos)
      .values({ repo, user_id: userId, disabled_at: at })
      .onConflictDoNothing()
      .returning({ repo: disabledRepos.repo });
    return added.length > 0;
  }

  /** Turn the repository's checks on again; false when they were not off. */
  async enableRepo(repo: string): Promise<boolean> {
    const removed = await this.db
      .delete(disabledRepos)
      .where(eq(disabledRepos.repo, repo))
      .returning({ repo: disabledRepos.repo });
    return removed.length > 0;
  }

  /** Stop the repository's sites showing as checking: a check that was running will be discarded. */
  async stopChecking(repo: string): Promise<void> {
    await this.db
      .update(domains)
      .set({ checking_since: null })
      .where(eq(domains.repo, repo));
  }
}
