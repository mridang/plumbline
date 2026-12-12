/**
 * @packageDocumentation
 *
 * Which sites a repository has, and where each came from. Four places can name
 * a site, and they are not equal:
 *
 * 1. a person adds it by hand (`manual`), and nothing ever removes it;
 * 2. a successful deployment reports its address as `environment_url`
 *    (`deployment`): proof that something is live there;
 * 3. the repository's `plumbline.yaml` lists it under `sites` (`config`);
 * 4. the Wrangler routes or the Website field suggest it (`fallback`), which
 *    is used only while neither 2 nor 3 has named a site, because a stale
 *    Website field is the usual way a dead address ends up on the dashboard.
 *
 * A repository's sites are those of 2 and 3 together, else those of 4. Each
 * site records its source, so a site is dropped when the place it came from
 * stops listing it: a file that no longer declares an address, a deployment
 * environment that now reports another address, a fallback once a real source
 * exists. This is the only place that adds or drops a repository's sites.
 */

import { MAX_DOMAINS } from './repository';
import type { Domain, DomainRepository } from './repository';

/** What is known about a repository's sites right now. */
export interface KnownSites {
  /**
   * The hosts the repository's file declares, or null when the file could not
   * be read (the sites it declared before are left alone).
   */
  readonly declared?: readonly string[] | null;

  /**
   * The hosts the Wrangler routes and the Website field suggest, or null when
   * they were not read (the fallback sites found before are left alone).
   */
  readonly fallback?: readonly string[] | null;
  /** The address a successful deployment of one environment just reported. */
  readonly deployed?: { readonly environment: string; readonly host: string };
}

/** What changed. */
export interface SiteChanges {
  /** Sites newly added. */
  readonly added: readonly string[];
  /** Sites dropped because their source no longer lists them. */
  readonly removed: readonly string[];
}

/** What settling one repository's sites left. */
export interface Settled {
  /** How many sites were newly added. */
  readonly added: number;
  /** The hosts the repository is deployed on, even where the limit on a person's domains kept a site off the dashboard. */
  readonly hosts: readonly string[];
}

/** Settles a repository's sites from what its sources say. */
export class SiteReconciler {
  readonly #domains: DomainRepository;

  /**
   * Make the reconciler.
   *
   * @param domains - the person's sites
   */
  public constructor(domains: DomainRepository) {
    this.#domains = domains;
  }

  /** Whether a site is one a deployment or the file named, which outranks a fallback. */
  public isReal(site: Readonly<Domain>): boolean {
    return site.source === 'config' || site.source === 'deployment';
  }

  /**
   * Settles a repository's sites from what its file and routes say and what its
   * deployments have already reported (those are in the database), and tells
   * what the repository is deployed on.
   *
   * @param userId - the person
   * @param repo - the repository's full name
   * @param known - what the file and the routes say
   * @returns how many sites were added and the hosts it is deployed on
   */
  public async settle(
    userId: number,
    repo: string,
    known: Readonly<KnownSites>,
  ): Promise<Settled> {
    const changes = await this.reconcile(userId, repo, known);
    const sites = await this.#domains.listDomainsOfRepo(userId, repo);
    const declared = known.declared ?? [];
    const real = declared.length > 0 || sites.some((site) => this.isReal(site));
    const deployedOn = new Set(sites.map((site) => site.host))
      .union(new Set(declared))
      .union(new Set(real ? [] : known.fallback));
    return { added: changes.added.length, hosts: [...deployedOn] };
  }

  /**
   * Brings the person's sites of `repo` in line with what is known: adds what the
   * sources name and drops what they no longer list. Never touches a `manual`
   * site, and never adds more than the person may keep.
   */
  public async reconcile(
    userId: number,
    repo: string,
    known: Readonly<KnownSites>,
  ): Promise<SiteChanges> {
    const added: string[] = [];
    const removed: string[] = [];
    // eslint-disable-next-line functional/no-let -- the room left is counted down as sites are added, in order
    let room = MAX_DOMAINS - (await this.#domains.countDomains(userId));

    const add = async (
      host: string,
      origin: Parameters<DomainRepository['addDomain']>[3],
    ): Promise<void> => {
      // A site the person already has costs nothing, so it is still tagged.
      if (room <= 0 && !(await this.#domains.findDomainByHost(userId, host))) {
        return;
      }
      const { created } = await this.#domains.addDomain(
        userId,
        host,
        repo,
        origin,
      );
      if (created) {
        // eslint-disable-next-line functional/immutable-data -- collects the hosts added, in the order they were added
        added.push(host);
        room -= 1;
      }
    };
    const drop = async (sites: readonly Domain[]): Promise<void> => {
      await this.#domains.deleteSites(
        userId,
        sites.map((site) => site.id),
      );
      // eslint-disable-next-line functional/immutable-data -- collects the hosts removed, in the order they were removed
      removed.push(...sites.map((site) => site.host));
    };

    const before = await this.#domains.listDomainsOfRepo(userId, repo);
    const declared = known.declared ?? null;
    if (declared !== null) {
      // eslint-disable-next-line functional/no-loop-statements -- each site is added after the last, because the room left depends on the ones before
      for (const host of declared) {
        await add(host, { source: 'config' });
      }
      await drop(
        before.filter(
          (site) => site.source === 'config' && !declared.includes(site.host),
        ),
      );
    }
    if (known.deployed) {
      const { environment, host } = known.deployed;
      await add(host, { source: 'deployment', environment });
      // The environment now reports another address; the old one is not live.
      await drop(
        before.filter(
          (site) =>
            site.source === 'deployment' &&
            site.environment === environment &&
            site.host !== host &&
            !(declared ?? []).includes(site.host),
        ),
      );
    }

    const now = await this.#domains.listDomainsOfRepo(userId, repo);
    if (now.some((site) => this.isReal(site))) {
      await drop(now.filter((site) => site.source === 'fallback'));
    } else if (known.fallback) {
      // eslint-disable-next-line functional/no-loop-statements -- each site is added after the last, because the room left depends on the ones before
      for (const host of known.fallback) {
        await add(host, { source: 'fallback' });
      }
      await drop(
        now.filter(
          (site) =>
            site.source === 'fallback' && !known.fallback?.includes(site.host),
        ),
      );
    } else {
      // Without a known fallback there is nothing to add or drop.
    }
    return { added, removed };
  }
}
