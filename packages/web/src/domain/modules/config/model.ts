/**
 * @packageDocumentation
 *
 * What a `plumbline.yaml` is made of once it is read: the file names looked
 * for, the kinds of deployment a file can change rules for, the keys it
 * understands, the zod models that read it leniently, the levels a rule can
 * have and the rules a deployment ends up with.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

/** How a rule reports. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** A rule set: the levels it sets, by rule id. */
export type RuleSet = Readonly<Record<string, Level>>;

/** The rule set a site with no configuration uses. */
export const DEFAULT_RULE_SET = 'plumbline:recommended';

/** The file names looked for in the root of a repository, in order. */
export const CONFIG_FILES = [
  'plumbline.yaml',
  'plumbline.yml',
  'plumbline.json',
] as const;

/** The kinds of deployment a configuration can change rules for. */
export const ENVIRONMENTS = ['production', 'preview'] as const;

/** A kind of deployment: the live site, or a preview of a branch. */
export type Environment = (typeof ENVIRONMENTS)[number];

/** Which findings open an issue on production. */
export type IssueLevel = 'error' | 'warning' | 'off';

/** The keys the top level of a configuration file understands, so the others can be reported. */
export const TOP_KEYS = [
  'extends',
  'rules',
  'environments',
  'issues',
  'dispatch',
  'enabled',
  'sites',
  'deployments',
  'previews',
];

/** The keys an environment can set. */
export const OVERLAY_KEYS = ['extends', 'rules'];

/** The keys the `deployments` setting understands. */
export const DEPLOYMENT_KEYS = ['environments'];

/** The settings an environment can change, as the reader takes them (leniently: its mistakes are reported, not refused). */
export class OverlayModel extends Model({
  extends: z.union([z.string(), z.array(z.string())]).optional(),
  rules: z.record(z.string(), z.unknown()).optional(),
}) {}

/** The deployment settings of a configuration file. */
export class DeploymentsModel extends Model({
  environments: z.array(z.string()).optional(),
}) {}

/** A whole configuration file, as the reader takes it. `json-schema.ts` builds the editor's JSON Schema from it. */
export class ConfigModel extends Model({
  ...OverlayModel.schema.shape,
  issues: z.enum(['error', 'warning', 'off']).optional(),
  dispatch: z.boolean().optional(),
  enabled: z.boolean().optional(),
  environments: z.record(z.string(), OverlayModel.schema).optional(),
  sites: z.array(z.string()).optional(),
  deployments: DeploymentsModel.schema.optional(),
  previews: z.record(z.string(), z.string()).optional(),
}) {}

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

/** The values that mean off: `false`, 0, `"0"` and `off`. */
export const OFF_LEVELS: ReadonlySet<unknown> = new Set<unknown>([
  false,
  0,
  '0',
  'off',
]);

/** The values that mean warn. */
export const WARN_LEVELS: ReadonlySet<unknown> = new Set<unknown>([
  1,
  '1',
  'warn',
  'warning',
]);

/** The values that mean error. */
export const ERROR_LEVELS: ReadonlySet<unknown> = new Set<unknown>([
  2,
  '2',
  'error',
]);

/** Levels set in order (a later one wins), and the mistakes found while reading them. */
export interface Step {
  readonly entries: readonly (readonly [string, Level])[];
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

/** What the config module needs to know of an address: whether it can be a site, and its host. */
export type SiteAddress =
  | { readonly ok: true; readonly host: string }
  | { readonly ok: false; readonly reason: string };
