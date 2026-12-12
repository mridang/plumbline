/**
 * @packageDocumentation
 *
 * What the loader reads and answers: the longest configuration file it reads,
 * the rules of a deployment, and the shape of a configuration file as the
 * config module reads it (copied here, structurally, so the module imports no
 * other module).
 */

/** The longest configuration file that is read; a real one is a few lines. */
export const CONFIG_MAX_BYTES = 32 * 1024;

/** The kinds of deployment a configuration can change rules for. */
export type Environment = 'production' | 'preview';

/** How a rule reports. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** Which findings open an issue on production. */
export type IssueLevel = 'error' | 'warning' | 'off';

/** Rule sets and rules to add on top of what came before. */
export interface Overlay {
  /** The rule sets, in order; undefined when the file does not say. */
  readonly extends?: readonly string[];
  readonly rules: Readonly<Record<string, unknown>>;
}

/** A configuration file as read: what it says and what is wrong with it. */
export interface LoadedConfig extends Overlay {
  /** The file it was read from. */
  readonly path: string;
  readonly environments: Readonly<Partial<Record<Environment, Overlay>>>;
  readonly issues: IssueLevel;
  /** Whether to send a `repository_dispatch` event after each run. */
  readonly dispatch: boolean;
  /** Whether checks are on for the repository; `enabled: false` turns every check off. */
  readonly enabled: boolean;
  /** The hosts of the file's `sites` (the addresses that can be a site; the others are problems). */
  readonly sites: readonly string[];
  /** The environment-name patterns whose deployments are sites; null when the file does not say (every non-preview one). */
  readonly siteEnvironments: readonly string[] | null;
  /** Which site a preview is compared with: an environment-name pattern and the host it stands for, in file order. */
  readonly previews: readonly (readonly [string, string])[];
  /** Everything that could not be understood, one sentence each. */
  readonly problems: readonly string[];
}

/** The rules a deployment is checked with, and what to tell the people who wrote the configuration. */
export interface ResolvedRules {
  /** The level of every rule that is not off, by rule id. */
  readonly levels: ReadonlyMap<string, Level>;
  /** Which findings open an issue. */
  readonly issues: IssueLevel;
  /** Whether to send a `repository_dispatch` event after each run. */
  readonly dispatch: boolean;
  /** Whether checks are on; false when the file says `enabled: false`. */
  readonly enabled: boolean;
  /** The hosts the file declares as sites. */
  readonly sites: readonly string[];
  /** The environment-name patterns whose deployments are sites; null for every non-preview environment. */
  readonly siteEnvironments: readonly string[] | null;
  /** Which site a preview is compared with, as environment-name patterns and hosts. */
  readonly previews: readonly (readonly [string, string])[];
  /** The mistakes in the configuration. */
  readonly problems: readonly string[];
  /** The file the rules came from; null when the repository has none. */
  readonly source: string | null;
}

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
