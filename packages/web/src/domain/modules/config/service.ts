/**
 * @packageDocumentation
 *
 * The config module's service: the pieces that read a repository's
 * `plumbline.yaml` and turn it into the rules a scan is judged by.
 */

import { DeploymentRulesReader } from './deployment-rules';
import { GlobMatcher } from './globs';
import { RepoConfigLoader } from './loader';
import { SiteAddressParser } from './addresses';
import { SuiteConfig } from './parser';
import { RuleEngine } from './rules';
import type { Catalogue, HostParser, RegistryHosts } from './ports';

/** What the config module is built from. */
export interface ConfigDependencies {
  /** Reads host names. */
  readonly hosts: HostParser;
  /** Knows the package registries and app stores. */
  readonly registries: RegistryHosts;
  /** The checks and rule sets a file can name. */
  readonly catalogue: Catalogue;
}

/** Everything the app knows about `plumbline.yaml`. */
export class ConfigService {
  /** Matches environment names and hosts against the file's patterns. */
  public readonly globs: GlobMatcher;
  /** Tells which addresses can be a site. */
  public readonly addresses: SiteAddressParser;
  /** Applies the levels of the rules to what the checks found. */
  public readonly rules: RuleEngine;
  /** Reads the file's text and works out the rules. */
  public readonly parser: SuiteConfig;
  /** Reads the file from GitHub. */
  public readonly loader: RepoConfigLoader;
  /** Works out the rules a deployment is checked with. */
  public readonly deploymentRules: DeploymentRulesReader;

  /**
   * Make the service.
   *
   * @param deps - what it is built from
   */
  public constructor(deps: ConfigDependencies) {
    this.globs = new GlobMatcher();
    this.addresses = new SiteAddressParser(deps.hosts, deps.registries);
    this.rules = new RuleEngine(deps.catalogue);
    this.parser = new SuiteConfig(this.addresses, deps.catalogue);
    this.loader = new RepoConfigLoader(this.parser);
    this.deploymentRules = new DeploymentRulesReader(this.parser, this.loader);
  }
}
