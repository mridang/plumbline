/**
 * @packageDocumentation
 *
 * The repositories module's service: it builds the two stores over one
 * database and hands them out, so callers reach each concern by name.
 */

import { DeployGapRepository, DisabledRepository } from './repository';
import type { Database } from '@/lib/cloudflare';
import type { RepoOwners, SiteChecking } from './ports';

/**
 * Everything the app keeps about repositories as such, one store for each
 * concern. Build it once per database through `services()`.
 */
export class RepositoriesService {
  /** Which repositories are switched off, by the switch or by their own file. */
  public readonly disabled: DisabledRepository;
  /** The environments whose deployment named no address. */
  public readonly deployGaps: DeployGapRepository;

  /**
   * Make the service.
   *
   * @param db - the database the module's tables are in
   * @param owners - who owns the installation that covers a repository
   * @param sites - the sites of a repository
   */
  public constructor(db: Database, owners: RepoOwners, sites: SiteChecking) {
    this.disabled = new DisabledRepository(db, owners, sites);
    this.deployGaps = new DeployGapRepository(db);
  }
}
