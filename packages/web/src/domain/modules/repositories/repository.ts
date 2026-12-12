/**
 * @packageDocumentation
 *
 * The two stores of this module over its tables: which repositories are
 * switched off, and which environments reported no address. Each class does
 * one job over one database; `service.ts` puts them together.
 */

import { and, asc, eq } from 'drizzle-orm';

import { configDisabledRepos, deployUrlGaps, disabledRepos } from './schema';
import type { Database } from '@/lib/cloudflare';
import type { RepoOwners, SiteChecking } from './ports';

/**
 * The repositories whose checks a person turned off. While a repository is
 * here its deployment and push webhooks are discarded, the schedule skips
 * its sites and its issue events are ignored. A repository's own
 * `plumbline.yaml` can turn checks off too (`enabled: false`); that is kept
 * in its own table because the file is its source of truth, and a repository
 * is off when either says so. Only the person who installed the app for a
 * repository may flip the switch. Closing the repository's open issues is
 * the `pause-repository` workflow's job; this class only keeps the flag.
 */
export class DisabledRepository {
  readonly #db: Database;
  readonly #owners: RepoOwners;
  readonly #sites: SiteChecking;

  /**
   * Make the store.
   *
   * @param db - the database the tables are in
   * @param owners - who owns the installation that covers a repository
   * @param sites - the sites of a repository
   */
  public constructor(db: Database, owners: RepoOwners, sites: SiteChecking) {
    this.#db = db;
    this.#owners = owners;
    this.#sites = sites;
  }

  /**
   * Whether a person turned the repository's checks off with the switch.
   *
   * @param repo - the repository's full name
   * @returns whether the switch is off
   */
  public async isRepoSwitchedOff(repo: string): Promise<boolean> {
    const [row] = await this.#db
      .select({ repo: disabledRepos.repo })
      .from(disabledRepos)
      .where(eq(disabledRepos.repo, repo))
      .limit(1);
    return row !== undefined;
  }

  /**
   * Whether the repository's own `plumbline.yaml` turns its checks off.
   *
   * @param repo - the repository's full name
   * @returns whether the file says `enabled: false`
   */
  public async isRepoFileDisabled(repo: string): Promise<boolean> {
    const [row] = await this.#db
      .select({ repo: configDisabledRepos.repo })
      .from(configDisabledRepos)
      .where(eq(configDisabledRepos.repo, repo))
      .limit(1);
    return row !== undefined;
  }

  /**
   * Whether checks are off for the repository, by the switch or by its file.
   * Either one is enough.
   *
   * @param repo - the repository's full name
   * @returns whether its checks are off
   */
  public async isRepoDisabled(repo: string): Promise<boolean> {
    return (
      (await this.isRepoSwitchedOff(repo)) ||
      (await this.isRepoFileDisabled(repo))
    );
  }

  /**
   * Whether the person may flip the repository's switch: they own the GitHub
   * App installation that covers it. Two reads by key, the repository's
   * name and then the installation.
   *
   * @param userId - the person's id
   * @param repo - the repository's full name
   * @returns whether they may
   */
  public async canManageRepo(userId: number, repo: string): Promise<boolean> {
    const installation = await this.#owners.installationOfRepo(repo);
    return (
      installation !== undefined &&
      (await this.#owners.ownerOfInstallation(installation)) === userId
    );
  }

  /**
   * Note that the repository's file turns checks off.
   *
   * @param repo - the repository's full name
   * @param at - when it was seen, as an ISO timestamp
   * @returns true when this is new, false when it was already noted
   */
  public async disableRepoByFile(
    repo: string,
    at = new Date().toISOString(),
  ): Promise<boolean> {
    const added = await this.#db
      .insert(configDisabledRepos)
      .values({ repo, disabled_at: at })
      .onConflictDoNothing()
      .returning({ repo: configDisabledRepos.repo });
    return added.length > 0;
  }

  /**
   * Note that the repository's file no longer turns checks off.
   *
   * @param repo - the repository's full name
   * @returns false when it had not been noted
   */
  public async enableRepoByFile(repo: string): Promise<boolean> {
    const removed = await this.#db
      .delete(configDisabledRepos)
      .where(eq(configDisabledRepos.repo, repo))
      .returning({ repo: configDisabledRepos.repo });
    return removed.length > 0;
  }

  /**
   * Turn the repository's checks off.
   *
   * @param userId - the person who turned them off
   * @param repo - the repository's full name
   * @param at - when, as an ISO timestamp
   * @returns true when this changed anything, false when they already were off
   */
  public async disableRepo(
    userId: number,
    repo: string,
    at = new Date().toISOString(),
  ): Promise<boolean> {
    const added = await this.#db
      .insert(disabledRepos)
      .values({ repo, user_id: userId, disabled_at: at })
      .onConflictDoNothing()
      .returning({ repo: disabledRepos.repo });
    return added.length > 0;
  }

  /**
   * Turn the repository's checks on again.
   *
   * @param repo - the repository's full name
   * @returns false when they were not off
   */
  public async enableRepo(repo: string): Promise<boolean> {
    const removed = await this.#db
      .delete(disabledRepos)
      .where(eq(disabledRepos.repo, repo))
      .returning({ repo: disabledRepos.repo });
    return removed.length > 0;
  }

  /**
   * Stop the repository's sites showing as checking, so a check that was
   * running will be discarded.
   *
   * @param repo - the repository's full name
   */
  public async stopChecking(repo: string): Promise<void> {
    await this.#sites.stopChecking(repo);
  }
}

/**
 * The environments of a repository whose latest successful deployment
 * reported no usable address. A deployment without an address cannot name a
 * site, so the repository page says so and how to fix it; the note goes as
 * soon as that environment reports an address. One row for each repository
 * and environment.
 */
export class DeployGapRepository {
  readonly #db: Database;

  /**
   * Make the store.
   *
   * @param db - the database the table is in
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Note that the environment's latest deployment reported no address.
   *
   * @param repo - the repository's full name
   * @param environment - the environment's name
   * @param timestamp - when it was seen, as an ISO timestamp
   */
  public async noteGap(
    repo: string,
    environment: string,
    timestamp = new Date().toISOString(),
  ): Promise<void> {
    await this.#db
      .insert(deployUrlGaps)
      .values({ repo, environment, seen_at: timestamp })
      .onConflictDoUpdate({
        target: [deployUrlGaps.repo, deployUrlGaps.environment],
        set: { seen_at: timestamp },
      });
  }

  /**
   * Forget the note, because the environment reported an address.
   *
   * @param repo - the repository's full name
   * @param environment - the environment's name
   */
  public async clearGap(repo: string, environment: string): Promise<void> {
    await this.#db
      .delete(deployUrlGaps)
      .where(
        and(
          eq(deployUrlGaps.repo, repo),
          eq(deployUrlGaps.environment, environment),
        ),
      );
  }

  /**
   * The environments of the repository that reported no address.
   *
   * @param repo - the repository's full name
   * @returns their names, in order
   */
  public async listGaps(repo: string): Promise<string[]> {
    const rows = await this.#db
      .select({ environment: deployUrlGaps.environment })
      .from(deployUrlGaps)
      .where(eq(deployUrlGaps.repo, repo))
      .orderBy(asc(deployUrlGaps.environment));
    return rows.map((row) => row.environment);
  }
}
