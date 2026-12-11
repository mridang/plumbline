/**
 * @packageDocumentation
 *
 * Reading the `plumbline.yaml` of a repository from GitHub at a commit.
 */

import { GitHubError, TooLargeError } from '@/lib/github';
import { CONFIG_FILES } from './parser';
import type { LoadedConfig, SuiteConfig } from './parser';
import type { GitHubClient } from '@/lib/github';

/** The longest configuration file that is read; a real one is a few lines. */
export const CONFIG_MAX_BYTES = 32 * 1024;

/** Reads a repository's configuration file. */
export class RepoConfigLoader {
  readonly #config: SuiteConfig;

  /**
   * Make the loader.
   *
   * @param config - parses the file's text
   */
  public constructor(config: SuiteConfig) {
    this.#config = config;
  }

  /**
   * The repository's configuration file at `ref`. The first of the file names
   * that exists wins; none is not a problem. Any other failure to read it is
   * returned as a sentence, so the rules can say they are the defaults.
   *
   * @param api - the GitHub client
   * @param repo - the repository's full name
   * @param ref - the commit
   * @returns the file, or why it could not be read
   */
  public async loadConfig(
    api: GitHubClient,
    repo: string,
    ref: string,
  ): Promise<{ loaded: LoadedConfig | null; unreadable: string | null }> {
    // eslint-disable-next-line functional/no-loop-statements -- the file names are tried in order, and the first that exists wins
    for (const name of CONFIG_FILES) {
      try {
        return {
          loaded: this.#config.parseConfig(
            await api.file(repo, name, ref, CONFIG_MAX_BYTES),
            name,
          ),
          unreadable: null,
        };
      } catch (error) {
        if (error instanceof GitHubError && error.status === 404) {
          continue;
        }
        if (error instanceof TooLargeError) {
          return {
            loaded: null,
            unreadable: `${name} is longer than ${CONFIG_MAX_BYTES / 1024} KB, so it was ignored and the default rules were used.`,
          };
        }
        return {
          loaded: null,
          unreadable: `${name} could not be read from GitHub (${error instanceof Error ? error.message : String(error)}), so the default rules were used.`,
        };
      }
    }
    return { loaded: null, unreadable: null };
  }
}
