/**
 * @packageDocumentation
 *
 * Where to send a user after they sign in. The value comes from a query
 * string, so it must be a path on this site and nothing else, or the login
 * page becomes an open redirect.
 */

/**
 * Accepts only return paths that stay on this site.
 *
 * @public
 */
export class ReturnPathPolicy {
  /**
   * The path if it is a safe same-site path (starts with a single `/`, no
   * backslashes or control characters), otherwise undefined.
   *
   * @param value - the value from the query string
   * @returns the path when it is safe, otherwise `undefined`
   */
  public sanitise(value?: string | null): string | undefined {
    if (!value || !value.startsWith('/') || value.startsWith('//')) {
      return undefined;
    }
    // Backslashes are treated as slashes by browsers (`/\evil.example`), and
    // control characters can smuggle in line breaks.
    return Array.from(value).some(
      (char) => char === '\\' || (char.codePointAt(0) ?? 0) < 0x20,
    )
      ? undefined
      : value;
  }
}
