/**
 * @packageDocumentation
 *
 * The standard files every site serves from its root, answered in one place so
 * no app has a route for each: `robots.txt`, `sitemap.xml`, the web app
 * manifest and `/.well-known/security.txt`, and any plain document the app
 * configures (`llms.txt`, a security policy).
 */

import { WebManifest } from './manifest';
import { RobotsFile } from './robots';
import { SecurityTxt } from './security';
import { SitemapFile } from './sitemap';
import type { ManifestOptions } from './manifest';
import type { SitemapPage } from './sitemap';

/** What a path serves. */
interface FileBody {
  /** Writes the file's text, given the time. */
  readonly text: (now: Date) => string;
  /** The file's media type. */
  readonly type: string;
  /** The file's cache rule. */
  readonly cache?: string;
  /** Who may load the file; the shell's default applies when absent. */
  readonly resourcePolicy?: string;
}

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

/** Where each standard file lives. */
export const FILE_PATHS = {
  robots: '/robots.txt',
  sitemap: '/sitemap.xml',
  manifest: '/manifest.webmanifest',
  security: '/.well-known/security.txt',
} as const;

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

/**
 * The standard files of a site.
 *
 * @public
 */
export class SiteFiles {
  /** The `robots.txt`. */
  public readonly robots: RobotsFile;
  /** The `sitemap.xml`. */
  public readonly sitemap: SitemapFile;
  /** The web app manifest. */
  public readonly manifest: WebManifest;
  /** The `security.txt`. */
  public readonly security: SecurityTxt;

  /** What each path serves. */
  readonly #files: ReadonlyMap<string, FileBody>;

  /**
   * Make the files.
   *
   * @param options - what the files say
   */
  public constructor(options: SiteFilesOptions) {
    this.robots = new RobotsFile(
      options.origin,
      options.robots.allow,
      options.robots.disallow,
    );
    this.sitemap = new SitemapFile(options.origin, options.sitemap);
    this.manifest = new WebManifest(options.manifest);
    this.security = new SecurityTxt({
      origin: options.origin,
      contact: options.security.contact,
      policy: options.security.policy,
    });
    this.#files = new Map<string, FileBody>([
      [
        FILE_PATHS.robots,
        {
          text: () => this.robots.text(),
          type: 'text/plain; charset=utf-8',
          cache: 'public, max-age=3600',
        },
      ],
      [
        FILE_PATHS.sitemap,
        {
          text: () => this.sitemap.xml(),
          type: 'application/xml; charset=utf-8',
          cache: 'public, max-age=3600',
        },
      ],
      [
        FILE_PATHS.manifest,
        {
          text: () => JSON.stringify(this.manifest.data()),
          type: 'application/manifest+json; charset=utf-8',
          cache: 'public, max-age=86400',
        },
      ],
      [
        FILE_PATHS.security,
        {
          text: (now) => this.security.text(now),
          type: 'text/plain; charset=utf-8',
          // Re-read daily, so the expiry date keeps moving ahead.
          cache: 'public, max-age=86400',
        },
      ],
      ...(options.documents ?? []).map((document): [string, FileBody] => [
        document.path,
        {
          text: () => document.body,
          type: document.contentType,
          ...(document.cacheControl === undefined
            ? {}
            : { cache: document.cacheControl }),
          ...(document.crossOriginResourcePolicy === undefined
            ? {}
            : { resourcePolicy: document.crossOriginResourcePolicy }),
        },
      ]),
    ]);
  }

  /**
   * The answer to a request for one of the files.
   *
   * @param request - the incoming request
   * @param now - the time, for the expiry of `security.txt`
   * @returns the file, or `undefined` when the request is for something else
   */
  public answer(request: Request, now = new Date()): Response | undefined {
    const file = this.#files.get(new URL(request.url).pathname);
    if (!file || (request.method !== 'GET' && request.method !== 'HEAD')) {
      return undefined;
    }
    return new Response(request.method === 'HEAD' ? null : file.text(now), {
      headers: {
        'Content-Type': file.type,
        ...(file.cache === undefined ? {} : { 'Cache-Control': file.cache }),
        ...(file.resourcePolicy === undefined
          ? {}
          : { 'Cross-Origin-Resource-Policy': file.resourcePolicy }),
      },
    });
  }
}
