/**
 * @packageDocumentation
 *
 * Sorts requests into the generic classes, by the paths the app names.
 */

import type { GenericClass, GenericPaths, EdgeLimits } from './classes';

/**
 * Sorts requests into the generic classes, by the paths the app names.
 *
 * @public
 */
export class GenericRequestClasses {
  /**
   * Make the classifier.
   *
   * @param options - the paths and classes the app names
   */
  public constructor(private readonly options: GenericPaths) {}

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
    if (this.options.coverPaths.has(pathname)) {
      return 'cover';
    }
    if (
      this.options.apiPrefixes.some((prefix) => pathname.startsWith(prefix))
    ) {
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
   * The limits of an app that has only the generic classes.
   *
   * @param sessionCookie - the name of the session cookie
   * @returns the limits of an app with only the generic classes
   */
  public limits(sessionCookie?: string): EdgeLimits {
    return {
      classes: this.options.classes,
      classify: (request) => this.kindOf(new URL(request.url).pathname),
      sessionCookie,
    };
  }
}
