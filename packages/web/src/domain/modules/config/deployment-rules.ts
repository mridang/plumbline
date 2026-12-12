/**
 * @packageDocumentation
 *
 * The rules a deployment is checked with: those in the repository's file at the
 * deployed commit, or the defaults when there is no commit to read it at or the
 * file cannot be read.
 */

import type { RepoConfigLoader } from './loader';
import type { ResolvedRules, SuiteConfig } from './parser';
import type { GitHubClient } from '@/lib/github';

/** The rules of a deployment, whether they were read from the file, and what the live site's rules ask for. */
export type DeploymentRules = ResolvedRules & {
  /** False when the file could not be read, so what it says is not known. */
  readonly read: boolean;
  /** The checks the live site's rules ask for, to tell which findings of a preview can be compared with it. */
  readonly liveChecks: ReadonlySet<string>;
};

/** What the rules of a deployment depend on. */
export interface RuleTarget {
  /** The repository's full name. */
  readonly repo: string;
  /** The deployed commit, when there is one. */
  readonly sha: string | null;
  /** The live site or a preview. */
  readonly environment: 'production' | 'preview';
}

/** Works out the rules a deployment is checked with. */
export class DeploymentRulesReader {
  readonly #config: SuiteConfig;
  readonly #loader: RepoConfigLoader;

  /**
   * Make the reader.
   *
   * @param config - works out the rules of a file
   * @param loader - reads the file from GitHub
   */
  public constructor(config: SuiteConfig, loader: RepoConfigLoader) {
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
    // `read` is false when the file could not be read, so what it says is not known.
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
