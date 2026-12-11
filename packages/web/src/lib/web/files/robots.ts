/**
 * @packageDocumentation
 *
 * `robots.txt`: which pages crawlers may read and which they are asked to stay
 * out of.
 */

/** One group of rules, for the crawlers its `userAgent` names. */
export interface RobotsGroup {
  /** The crawlers the group is for; `*` is every crawler. */
  readonly userAgent: string;
  /** The paths crawlers may read. */
  readonly allow: readonly string[];
  /** The paths crawlers are asked to stay out of. */
  readonly disallow: readonly string[];
}

/**
 * The `robots.txt` of a site: one group, for every crawler.
 *
 * @public
 */
export class RobotsFile {
  /**
   * Make the file.
   *
   * @param origin - the site's public address, with no trailing slash
   * @param allow - the paths crawlers may read
   * @param disallow - the paths crawlers are asked to stay out of
   */
  public constructor(
    private readonly origin: string,
    private readonly allow: readonly string[],
    private readonly disallow: readonly string[],
  ) {}

  /**
   * The groups of rules.
   *
   * @returns one group, for every crawler
   */
  public rules(): readonly RobotsGroup[] {
    return [{ userAgent: '*', allow: this.allow, disallow: this.disallow }];
  }

  /**
   * Where the sitemap is.
   *
   * @returns the sitemap's absolute address
   */
  public sitemap(): string {
    return `${this.origin}/sitemap.xml`;
  }

  /**
   * The file as crawlers read it.
   *
   * @returns the text of `robots.txt`
   */
  public text(): string {
    const groups = this.rules().map((group) =>
      [
        `User-Agent: ${group.userAgent}`,
        ...group.allow.map((path) => `Allow: ${path}`),
        ...group.disallow.map((path) => `Disallow: ${path}`),
      ].join('\n'),
    );
    return `${groups.join('\n\n')}\n\nSitemap: ${this.sitemap()}\n`;
  }
}
