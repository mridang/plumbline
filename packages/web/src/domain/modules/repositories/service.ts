/**
 * @packageDocumentation
 *
 * The repositories module's service: which repositories are switched off, which
 * environments reported no address, and which repositories each person may see.
 */

import { AccessRepository } from './access';
import { DeployGapRepository } from './gaps';
import { DisabledRepository } from './disabled';
import type { Database } from '@/lib/cloudflare';
import type { RepoOwners, SiteChecking } from './ports';

/** Everything the app keeps about repositories as such. */
export class RepositoriesService {
  /** Which repositories are switched off. */
  public readonly disabled: DisabledRepository;
  /** The deployments that named no address. */
  public readonly deployGaps: DeployGapRepository;
  /** Who can see which repository. */
  public readonly access: AccessRepository;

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
    this.access = new AccessRepository(db);
  }
}
