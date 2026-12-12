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

import type {
  KnownSites,
  Settled,
  Site,
  SiteChanges,
  SiteOrigin,
} from './model';
import type { SiteStore } from './ports';

/** The sites added so far in one settling, and how many more the person may keep. */
interface Tally {
  readonly added: readonly string[];
  readonly room: number;
}

/**
 * Add hosts one after the other, because the room left depends on the ones
 * before. A site the person already has costs no room, so it is still added
 * (and so tagged with its source) when the room is used up.
 *
 * @param store - the person's stored sites
 * @param userId - the person
 * @param repo - the repository's full name
 * @param hosts - the hosts to add
 * @param origin - what found them
 * @param tally - what has been added so far
 * @returns the tally with these hosts counted
 */
async function addAll(
  store: SiteStore,
  userId: number,
  repo: string,
  hosts: readonly string[],
  origin: SiteOrigin,
  tally: Tally,
): Promise<Tally> {
  return hosts.reduce(async (previous, host) => {
    const state = await previous;
    if (state.room <= 0 && !(await store.findSiteByHost(userId, host))) {
      return state;
    }
    const { created } = await store.addSite(userId, host, repo, origin);
    return created
      ? { added: [...state.added, host], room: state.room - 1 }
      : state;
  }, Promise.resolve(tally));
}

/**
 * Remove sites.
 *
 * @param store - the person's stored sites
 * @param userId - the person
 * @param sites - the sites to remove
 * @returns the hosts removed
 */
async function dropSites(
  store: SiteStore,
  userId: number,
  sites: readonly Site[],
): Promise<string[]> {
  await store.deleteSites(
    userId,
    sites.map((site) => site.id),
  );
  return sites.map((site) => site.host);
}

/**
 * Settles a repository's sites from what its sources say. It is the only
 * place that decides which sites a repository has, so the dashboard, the
 * schedule and the issues all agree.
 */
export class SitesService {
  readonly #store: SiteStore;

  /**
   * Make the service.
   *
   * @param store - the person's stored sites
   */
  public constructor(store: SiteStore) {
    this.#store = store;
  }

  /**
   * Whether a site is one a deployment or the file named, which outranks a fallback.
   *
   * @param site - the site
   * @returns whether it is a real one
   */
  public isReal(site: Readonly<Site>): boolean {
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
    const sites = await this.#store.listSitesOfRepo(userId, repo);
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
   * site, and never adds more than the person may keep. A site the person
   * already has costs no room, so it is still tagged with its source.
   *
   * @param userId - the person
   * @param repo - the repository's full name
   * @param known - what the file, the routes and the last deployment say
   * @returns the hosts added and dropped
   */
  public async reconcile(
    userId: number,
    repo: string,
    known: Readonly<KnownSites>,
  ): Promise<SiteChanges> {
    const store = this.#store;
    const start: Tally = {
      added: [],
      room: store.maxSites - (await store.countSites(userId)),
    };
    const before = await store.listSitesOfRepo(userId, repo);
    const declared = known.declared ?? null;
    const deployed = known.deployed;

    const afterFile =
      declared === null
        ? start
        : await addAll(
            store,
            userId,
            repo,
            declared,
            { source: 'config' },
            start,
          );
    const droppedFile =
      declared === null
        ? []
        : await dropSites(
            store,
            userId,
            before.filter(
              (site) =>
                site.source === 'config' && !declared.includes(site.host),
            ),
          );
    const afterDeploy = deployed
      ? await addAll(
          store,
          userId,
          repo,
          [deployed.host],
          { source: 'deployment', environment: deployed.environment },
          afterFile,
        )
      : afterFile;
    const droppedDeploy = deployed
      ? await dropSites(
          store,
          userId,
          before.filter(
            (site) =>
              site.source === 'deployment' &&
              site.environment === deployed.environment &&
              site.host !== deployed.host &&
              !(declared ?? []).includes(site.host),
          ),
        )
      : [];

    const now = await store.listSitesOfRepo(userId, repo);
    const { fallback } = known;
    if (now.some((site) => this.isReal(site))) {
      const droppedFallback = await dropSites(
        store,
        userId,
        now.filter((site) => site.source === 'fallback'),
      );
      return {
        added: afterDeploy.added,
        removed: [...droppedFile, ...droppedDeploy, ...droppedFallback],
      };
    }
    if (!fallback) {
      return {
        added: afterDeploy.added,
        removed: [...droppedFile, ...droppedDeploy],
      };
    }
    const afterFallback = await addAll(
      store,
      userId,
      repo,
      fallback,
      { source: 'fallback' },
      afterDeploy,
    );
    const droppedFallback = await dropSites(
      store,
      userId,
      now.filter(
        (site) => site.source === 'fallback' && !fallback.includes(site.host),
      ),
    );
    return {
      added: afterFallback.added,
      removed: [...droppedFile, ...droppedDeploy, ...droppedFallback],
    };
  }
}
