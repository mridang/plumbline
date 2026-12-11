/**
 * @packageDocumentation
 *
 * The badge a repository shows in its README: the signature in its address,
 * the score it shows and the image drawn from it.
 */

import { BadgeRenderer } from './renderer';
import { BadgeRepository } from './repository';
import { BadgeScorer } from './scorer';
import { BadgeSigner } from './signer';
import type { ScoredSite } from './scorer';
import type { Database } from '@/domain/db';

/** Signs badge addresses, scores repositories and draws the badge. */
export class BadgeService {
  /** The sites of a repository, as the badge scores them. */
  public readonly repository: BadgeRepository;
  readonly #signer: BadgeSigner;
  readonly #scorer = new BadgeScorer();
  readonly #renderer = new BadgeRenderer();

  /**
   * Make the service.
   *
   * @param db - the database the sites are read from
   * @param secret - the app's signing secret
   */
  public constructor(db: Database, secret: string) {
    this.#signer = new BadgeSigner(secret);
    this.repository = new BadgeRepository(db);
  }

  /**
   * The signature for a repository.
   *
   * @param repo - the repository, as `owner/name`
   * @returns the signature, as hex
   */
  public async sign(repo: string): Promise<string> {
    return this.#signer.sign(repo);
  }

  /**
   * Whether `signature` is the one the app handed out for a repository.
   *
   * @param repo - the repository, as `owner/name`
   * @param signature - the signature from the address
   * @returns whether it matches
   */
  public async verify(repo: string, signature: string): Promise<boolean> {
    return this.#signer.verify(repo, signature);
  }

  /**
   * The path of a repository's badge.
   *
   * @param repo - the repository, as `owner/name`
   * @returns its path
   */
  public async path(repo: string): Promise<string> {
    return this.#signer.path(repo);
  }

  /**
   * The score of one site, or null when it has not been checked.
   *
   * @param site - the site
   * @returns the score out of 100
   */
  public siteScore(site: Readonly<ScoredSite>): number | null {
    return this.#scorer.siteScore(site);
  }

  /**
   * The badge image of a repository's sites.
   *
   * @param sites - the repository's sites
   * @returns the SVG
   */
  public image(sites: readonly ScoredSite[]): string {
    const score = this.#scorer.repoScore(sites);
    return this.#renderer.draw(
      'plumbline',
      score === null ? 'not checked' : `${score}%`,
      this.#scorer.colourOf(score),
    );
  }
}
