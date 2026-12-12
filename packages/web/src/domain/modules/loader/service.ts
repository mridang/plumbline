/**
 * @packageDocumentation
 *
 * Reads the `plumbline.yaml` of a repository from GitHub at a commit, and works
 * out the rules a deployment is checked with from it. A file that is not there
 * is not a problem, and one that cannot be read gives the default rules with a
 * sentence that says so.
 */

import { GitHubError, TooLargeError } from '@/lib/github';
import { CONFIG_MAX_BYTES } from './model';
import type { DeploymentRules, LoadedConfig, RuleTarget } from './model';
import type { ConfigReader } from './ports';
import type { GitHubClient } from '@/lib/github';

/**
 * Reads a repository's configuration file from GitHub at a commit. The first of
 * the file names that exists wins, and the file not being there is not a
 * problem.
 */
export class RepoConfigLoader {
  readonly #config: ConfigReader;

  /**
   * Make the loader.
   *
   * @param config - parses the file's text
   */
  public constructor(config: ConfigReader) {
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
    return this.#firstOf(api, repo, ref, this.#config.files);
  }

  /**
   * Try the file names in order and answer for the first that exists.
   *
   * @param api - the GitHub client
   * @param repo - the repository's full name
   * @param ref - the commit
   * @param names - the file names still to try
   * @returns the file, or why it could not be read
   */
  async #firstOf(
    api: GitHubClient,
    repo: string,
    ref: string,
    names: readonly string[],
  ): Promise<{ loaded: LoadedConfig | null; unreadable: string | null }> {
    const [name, ...rest] = names;
    if (name === undefined) {
      return { loaded: null, unreadable: null };
    }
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
        return this.#firstOf(api, repo, ref, rest);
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
}

/**
 * Works out the rules a deployment is checked with: those in the repository's
 * file at the deployed commit, or the defaults when there is no commit to read
 * it at or the file cannot be read.
 */
export class DeploymentRulesReader {
  readonly #config: ConfigReader;
  readonly #loader: RepoConfigLoader;

  /**
   * Make the reader.
   *
   * @param config - works out the rules of a file
   * @param loader - reads the file from GitHub
   */
  public constructor(config: ConfigReader, loader: RepoConfigLoader) {
    this.#config = config;
    this.#loader = loader;
  }

  /**
   * The rules for a deployment: those in the repository's file at that commit, or the defaults.
   *
   * @param api - the GitHub client, or null when there is none
   * @param deployed - the deployment
   * @returns the rules
   */
  public async rulesFor(
    api: GitHubClient | null,
    deployed: Readonly<RuleTarget>,
  ): Promise<DeploymentRules> {
    const config = this.#config;
    if (!api || !deployed.sha) {
      return {
        ...config.resolveRules(null, deployed.environment),
        read: false,
        liveChecks: new Set(
          config.resolveRules(null, 'production').levels.keys(),
        ),
      };
    }
    const { loaded, unreadable } = await this.#loader.loadConfig(
      api,
      deployed.repo,
      deployed.sha,
    );
    const rules = config.resolveRules(loaded, deployed.environment);
    const liveChecks = new Set(
      config.resolveRules(loaded, 'production').levels.keys(),
    );
    return unreadable
      ? {
          ...rules,
          problems: [...rules.problems, unreadable],
          read: false,
          liveChecks,
        }
      : { ...rules, read: true, liveChecks };
  }
}
