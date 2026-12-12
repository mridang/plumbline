/**
 * @packageDocumentation
 *
 * The badge a repository shows in its README. {@link BadgeService} is what
 * the rest of the app uses; the signer, scorer and renderer are the rules it
 * is built from and are exported so each can be tested on its own.
 */

import { timingSafeEqual } from 'node:crypto';

import { ERROR_COST, SIGNATURE_LENGTH, WARNING_COST } from './model';
import type { ScoredSite } from './model';
import type { SiteStandings } from './ports';

/**
 * Signs and checks the addresses of repositories' badges. The badge is
 * public, but only the address the app handed out serves it, so a
 * repository's score cannot be read by guessing names.
 */
export class BadgeSigner {
  readonly #secret: string;

  /**
   * Make the signer.
   *
   * @param secret - the app's signing secret; changing it invalidates every badge address
   */
  public constructor(secret: string) {
    this.#secret = secret;
  }

  /**
   * The signature for a repository: the first 20 hex digits of an HMAC of
   * its lower-cased name, so case does not matter.
   *
   * @param repo - the repository, as `owner/name`
   * @returns the signature, as hex
   */
  public async sign(repo: string): Promise<string> {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(this.#secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const mac = await crypto.subtle.sign(
      'HMAC',
      key,
      new TextEncoder().encode(`badge:${repo.toLowerCase()}`),
    );
    return Buffer.from(mac).toString('hex').slice(0, SIGNATURE_LENGTH);
  }

  /**
   * Whether a signature is the one for a repository, compared in constant
   * time so the check does not leak how much of it was right.
   *
   * @param repo - the repository, as `owner/name`
   * @param signature - the signature from the address
   * @returns whether it matches
   */
  public async verify(repo: string, signature: string): Promise<boolean> {
    const expected = Buffer.from(await this.sign(repo));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /**
   * The address of a repository's badge.
   *
   * @param repo - the repository, as `owner/name`
   * @returns the path, ending in the signature and `.svg`
   */
  public async path(repo: string): Promise<string> {
    return `/badge/${repo}/${await this.sign(repo)}.svg`;
  }
}

/**
 * Works out the score of a site and of a repository, and the colour of a
 * score. A site starts at 100 and loses 15 for each error and 5 for each
 * warning, never below 0. A repository's score is the average of the scores
 * of its checked sites, rounded. A site that did not answer scores 0, and
 * one never checked has no score at all.
 */
export class BadgeScorer {
  /**
   * The score of one site.
   *
   * @param site - the site
   * @returns the score out of 100, or null when it has not been checked
   */
  public siteScore(site: Readonly<ScoredSite>): number | null {
    if (site.state === 'unchecked') {
      return null;
    }
    if (site.state === 'unreachable') {
      return 0;
    }
    return Math.max(
      0,
      100 - ERROR_COST * site.errors - WARNING_COST * site.warnings,
    );
  }

  /**
   * The score of a repository.
   *
   * @param sites - the repository's sites
   * @returns the rounded average of the checked sites, or null when none has been checked
   */
  public repoScore(sites: readonly ScoredSite[]): number | null {
    const scores = sites.flatMap((site) => {
      const score = this.siteScore(site);
      return score === null ? [] : [score];
    });
    return scores.length === 0
      ? null
      : Math.round(
          scores.reduce((sum, score) => sum + score, 0) / scores.length,
        );
  }

  /**
   * The colour a score is shown in: green from 90, amber from 70, red below,
   * grey when there is no score.
   *
   * @param score - the score, or null
   * @returns a hex colour
   */
  public colourOf(score: number | null): string {
    if (score === null) {
      return '#9f9f9f';
    }
    if (score >= 90) {
      return '#2da44e';
    }
    return score >= 70 ? '#dbab09' : '#cf222e';
  }
}

/**
 * Text made safe to place inside SVG.
 *
 * @param text - any text
 * @returns the text with markup characters escaped
 */
function escapeText(text: string): string {
  return text.replaceAll(
    /[&<>"']/gu,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char] ?? char,
  );
}

/**
 * The width of one part of the badge. There is no font to measure in a
 * Worker, so it is estimated at 6.5 pixels a character for 11 px Verdana,
 * which is close.
 *
 * @param text - the text the part holds
 * @returns the width in pixels
 */
function widthOf(text: string): number {
  return Math.round(text.length * 6.5 + 12);
}

/**
 * Draws a flat two-part badge as SVG, in the style READMEs usually carry: a
 * grey label on the left and a coloured value on the right. Every piece of
 * text is escaped, so a label or colour cannot inject markup.
 */
export class BadgeRenderer {
  /**
   * Draw a badge.
   *
   * @param label - the text on the left
   * @param value - the text on the right
   * @param colour - the background of the right part
   * @returns the SVG document
   */
  public draw(label: string, value: string, colour: string): string {
    const left = widthOf(label);
    const right = widthOf(value);
    const width = left + right;
    const title = escapeText(`${label}: ${value}`);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${title}"><title>${title}</title><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${left}" height="20" fill="#555"/><rect x="${left}" width="${right}" height="20" fill="${escapeText(colour)}"/><rect width="${width}" height="20" fill="url(#s)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${left / 2}" y="14">${escapeText(label)}</text><text x="${left + right / 2}" y="14">${escapeText(value)}</text></g></svg>`;
  }
}

/**
 * The badge of a repository: signs its address, scores its sites and draws
 * the image. Build one per request through `services()`.
 */
export class BadgeService {
  /** Where the sites of a repository and how each stands are read from. */
  public readonly repository: SiteStandings;
  readonly #signer: BadgeSigner;
  readonly #scorer = new BadgeScorer();
  readonly #renderer = new BadgeRenderer();

  /**
   * Make the service.
   *
   * @param sites - tells how the sites of a repository stand
   * @param secret - the app's signing secret
   */
  public constructor(sites: SiteStandings, secret: string) {
    this.#signer = new BadgeSigner(secret);
    this.repository = sites;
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
   * The score of one site.
   *
   * @param site - the site
   * @returns the score out of 100, or null when it has not been checked
   */
  public siteScore(site: Readonly<ScoredSite>): number | null {
    return this.#scorer.siteScore(site);
  }

  /**
   * The badge image of a repository's sites.
   *
   * @param sites - the repository's sites
   * @returns the SVG, saying "not checked" when no site has a score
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
