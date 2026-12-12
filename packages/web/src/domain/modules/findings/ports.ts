/**
 * @packageDocumentation
 *
 * What the comparison of findings needs from outside it: matching the name of a
 * deployment environment against a pattern of the configuration file. The
 * composition root satisfies the port with the globs module.
 */

/** Matches the name of a deployment environment against a pattern of the configuration file. */
export interface EnvironmentMatcher {
  /**
   * Whether `name` is matched by the glob `pattern`.
   *
   * @param pattern - the pattern, with `*` and `?`
   * @param name - the environment's name
   * @returns whether the whole name matches
   */
  matches(pattern: string, name: string): boolean;
}
