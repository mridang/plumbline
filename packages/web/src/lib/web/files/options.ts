/**
 * @packageDocumentation
 *
 * What the standard files of a site say: the site's address, what crawlers may
 * read, the pages worth indexing, the installed app's name and icons, the
 * security contact, and any plain text documents the app serves from its own
 * paths. {@link SiteFiles} in `site.ts` turns these into the files.
 */

import type { ManifestOptions } from './manifest';
import type { SitemapPage } from './sitemap';

/** A text document the app serves from a path of its own. */
export interface SiteDocument {
  /** Where it is served, such as `/llms.txt`. */
  readonly path: string;
  /** Its media type. */
  readonly contentType: string;
  /** Its text. */
  readonly body: string;
  /** Its cache rule; none is sent when absent. */
  readonly cacheControl?: string;
  /** Who may load it, such as `cross-origin`; the shell's default applies when absent. */
  readonly crossOriginResourcePolicy?: string;
}

/** What the standard files say. */
export interface SiteFilesOptions {
  /** The site's public address, with no trailing slash. */
  readonly origin: string;
  /** What crawlers may read and what they are asked to stay out of. */
  readonly robots: {
    /** The paths crawlers may read. */
    readonly allow: readonly string[];
    /** The paths crawlers are asked to stay out of. */
    readonly disallow: readonly string[];
  };
  /** The pages worth indexing. */
  readonly sitemap: readonly SitemapPage[];
  /** What the installed app is called and looks like. */
  readonly manifest: ManifestOptions;
  /** Who to tell about a security problem. */
  readonly security: {
    /** Who to tell, such as `mailto:security@example.com`. */
    readonly contact: string;
    /** The address of the disclosure policy. */
    readonly policy: string;
  };
  /** The plain documents served besides the standard files. */
  readonly documents?: readonly SiteDocument[];
}
