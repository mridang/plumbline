/**
 * @packageDocumentation
 *
 * The repositories whose checks a person turned off. While a repository is in
 * the table its deployment and push webhooks are discarded, the schedule skips
 * its sites and its issue events are ignored. Turning checks off also closes
 * the repository's open issues (see the `pause-repository` workflow); this module only keeps
 * the flag. A repository's own `plumbline.yaml` can turn checks off too
 * (`enabled: false`); that is kept in its own table, since the file is its
 * source of truth, and a repository is off when either says so. Only the person
 * who installed the app for a repository may flip the switch.
 */

import { eq } from 'drizzle-orm';

import { configDisabledRepos, disabledRepos } from './schema';
import type { Database } from '@/lib/cloudflare';
import type { RepoOwners, SiteChecking } from './ports';

/** Reads and writes disabled rows through one database. */
export class DisabledRepository {
  constructor(
    private readonly db: Database,
    private readonly owners: RepoOwners,
    private readonly sites: SiteChecking,
  ) {}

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
    const installation = await this.owners.installationOfRepo(repo);
    return (
      installation !== undefined &&
      (await this.owners.ownerOfInstallation(installation)) === userId
    );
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
    await this.sites.stopChecking(repo);
  }
}
