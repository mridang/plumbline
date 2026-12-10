/**
 * @packageDocumentation
 *
 * Sorts requests into the classes every app has, by the paths of the app.
 */

import { GENERIC_CLASSES } from './classes';
import type { EdgeLimits, GenericClass } from './classes';

/**
 * What a {@link GenericRequestClasses} needs to know about the app's paths.
 *
 * @public
 */
export interface GenericRequestClassesOptions {
  /** Paths served as static files: nothing to protect, and a page loads dozens of them. */
  readonly staticPrefixes: readonly string[];
  /** The files at the root that are read by crawlers and cost nothing to serve. */
  readonly discoveryPaths: ReadonlySet<string>;
  /** The address browsers send their policy reports to. */
  readonly reportPath: string;
}

/**
 * Sorts requests into the classes every app has.
 *
 * @public
 */
export class GenericRequestClasses {
  /**
   * Make the classifier.
   *
   * @param options - the paths of this app that decide the class
   */
  public constructor(private readonly options: GenericRequestClassesOptions) {}

  /**
   * Which of the {@link GenericClass}es a path belongs to, or undefined for a
   * static file that is not counted at all.
   *
   * @param pathname - the path of the request
   * @returns the class, or `undefined` for a static file
   */
  public kindOf(pathname: string): GenericClass | undefined {
    if (
      this.options.staticPrefixes.some((prefix) => pathname.startsWith(prefix))
    ) {
      return undefined;
    }
    if (pathname === this.options.reportPath) {
      return 'reports';
    }
    if (pathname === '/img') {
      return 'cover';
    }
    if (pathname.startsWith('/api/') || pathname.startsWith('/rpc/')) {
      return this.options.discoveryPaths.has(pathname) ? 'discovery' : 'api';
    }
    if (
      pathname.startsWith('/.well-known/') ||
      this.options.discoveryPaths.has(pathname)
    ) {
      return 'discovery';
    }
    return 'site';
  }

  /**
   * The limits of an app that has only the {@link GENERIC_CLASSES}.
   *
   * @param sessionCookie - the name of the session cookie
   * @returns the limits of an app with only the generic classes
   */
  public limits(sessionCookie?: string): EdgeLimits {
    return {
      classes: GENERIC_CLASSES,
      classify: (request) => this.kindOf(new URL(request.url).pathname),
      sessionCookie,
    };
  }
}
