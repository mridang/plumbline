/**
 * @packageDocumentation
 *
 * What the loader needs from outside it: the reader that turns a file's text
 * into a configuration and works out its rules. The composition root satisfies
 * the port with the config module's service.
 */

import type { Environment, LoadedConfig, ResolvedRules } from './model';

/** Reads a configuration file's text and works out the rules it sets. */
export interface ConfigReader {
  /** The names a configuration file may have in the root of a repository, in the order they are tried. */
  readonly files: readonly string[];
  /**
   * Read a configuration file; never throws.
   *
   * @param text - the file's text
   * @param path - the file's name
   * @returns the configuration, with the problems found
   */
  parseConfig(text: string, path: string): LoadedConfig;
  /**
   * The rules for a kind of deployment.
   *
   * @param loaded - the file as read, or null when there is none
   * @param environment - the kind of deployment
   * @returns the rules, with the problems found
   */
  resolveRules(
    loaded: LoadedConfig | null,
    environment: Environment,
  ): ResolvedRules;
}
