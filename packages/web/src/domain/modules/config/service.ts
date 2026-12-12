/**
 * @packageDocumentation
 *
 * Reads the `plumbline.yaml` a repository can keep to choose its rules, the way
 * ESLint reads its configuration:
 *
 * ```yaml
 * extends: plumbline:recommended      # a rule set, or a list of them
 * rules:
 *   seo-viewport: error               # off, warn, error or on
 *   "tag:seo": warn                   # a whole group: section:, tag:, target:, tier:, source:
 * environments:                       # changes for one kind of deployment
 *   preview:
 *     rules:
 *       seo-http-status: warn
 * ```
 *
 * A rule set can be pinned to a catalogue version (`plumbline:recommended@1`):
 * it then holds only the checks that were in the catalogue by that version. A
 * file is never required: without one a site gets `plumbline:recommended`.
 */

import { parse } from 'yaml';
import { z } from 'zod';

import {
  CONFIG_FILES,
  ConfigModel,
  DEFAULT_RULE_SET,
  DEPLOYMENT_KEYS,
  ENVIRONMENTS,
  ERROR_LEVELS,
  OFF_LEVELS,
  OVERLAY_KEYS,
  TOP_KEYS,
  WARN_LEVELS,
} from './model';
import type {
  Environment,
  Level,
  LoadedConfig,
  Overlay,
  ResolvedRules,
  RuleSet,
  Step,
} from './model';
import type { AddressReader, Catalogue } from './ports';

/**
 * The names in an `extends` value.
 *
 * @param value - a rule set name, a list of them, or nothing
 * @returns the names as a list, or undefined when the file says nothing
 */
function namesOf(value: string | string[] | undefined): string[] | undefined {
  return value === undefined ? undefined : [value].flat();
}

/**
 * A configuration that says nothing, with `problems` explaining why.
 *
 * @param path - the file it was read from
 * @param problems - why nothing could be read
 * @returns the empty configuration
 */
function empty(path: string, problems: readonly string[]): LoadedConfig {
  return {
    path,
    rules: {},
    environments: {},
    issues: 'error',
    dispatch: false,
    enabled: true,
    sites: [],
    siteEnvironments: null,
    previews: [],
    problems,
  };
}

/** A plain JSON object, as `plumbline.yaml` is read. */
const JsonObject = z.record(z.string(), z.unknown());

/**
 * The settings of one environment as written, or none when they are not a mapping.
 *
 * @param environments - the file's `environments` value
 * @param name - the environment
 * @returns the environment's settings as written
 */
function rawOverlay(
  environments: unknown,
  name: string,
): Readonly<Record<string, unknown>> {
  const all = JsonObject.safeParse(environments);
  return all.success ? (JsonObject.safeParse(all.data[name]).data ?? {}) : {};
}

/**
 * The unknown keys of `value`, as sentences.
 *
 * @param value - a mapping from the file
 * @param allowed - the keys that are understood
 * @param where - the place, for the sentences
 * @returns one sentence for each key that is not understood
 */
function strayKeys(
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
  where: string,
): string[] {
  return Object.keys(value)
    .filter((key) => !allowed.includes(key))
    .map((key) => `Unknown key "${key}"${where}.`);
}

/**
 * The distinct hosts of a list of addresses, and a problem for each one that cannot be a site.
 *
 * @param reader - tells which addresses can be a site
 * @param addresses - the addresses as written in the file
 * @param where - the setting they were written in, for the problem sentences
 * @param path - the file, for the problem sentences
 * @returns the hosts and the problems
 */
function hostsOf(
  reader: AddressReader,
  addresses: readonly string[],
  where: string,
  path: string,
) {
  const sites = addresses.map((address) => ({
    address,
    site: reader.parse(address),
  }));
  return {
    hosts: [
      ...new Set(sites.flatMap(({ site }) => (site.ok ? [site.host] : []))),
    ],
    problems: sites.flatMap(({ address, site }) =>
      site.ok
        ? []
        : [
            `${path}: "${address}" in ${where} ${site.reason}, so it was ignored.`,
          ],
    ),
  };
}

/**
 * The `previews` mapping as pattern and host pairs, and a problem for each target that cannot be a site.
 *
 * @param reader - tells which addresses can be a site
 * @param mapping - the mapping as written in the file
 * @param path - the file, for the problem sentences
 * @returns the pairs and the problems
 */
function previewsOf(
  reader: AddressReader,
  mapping: Readonly<Record<string, string>>,
  path: string,
) {
  const sites = Object.entries(mapping).map(([pattern, address]) => ({
    pattern,
    address,
    site: reader.parse(address),
  }));
  return {
    pairs: sites.flatMap(({ pattern, site }) =>
      site.ok ? [[pattern, site.host] as const] : [],
    ),
    problems: sites.flatMap(({ pattern, address, site }) =>
      site.ok
        ? []
        : [
            `${path}: "${address}" for "${pattern}" in previews ${site.reason}, so it was ignored.`,
          ],
    ),
  };
}

/** Builds the rule sets a configuration file can extend. */
export class RuleSetBuilder {
  /**
   * The rule sets that ship with the app, by the name a configuration file
   * extends, worked out from the catalogue's definitions.
   *
   * @param catalogue - the checks and rule sets
   * @returns each set's levels, by set name
   */
  public ruleSetsOf(
    catalogue: Pick<Catalogue, 'ruleSets'>,
  ): Readonly<Record<string, RuleSet>> {
    return Object.fromEntries(
      catalogue.ruleSets.map((set) => [
        set.id,
        Object.fromEntries(set.members.map((id) => [id, 'on' as const])),
      ]),
    );
  }
}

/** The builder the reader asks for the rule sets of its catalogue. */
const ruleSetBuilder = new RuleSetBuilder();

/**
 * Reads a repository's `plumbline.yaml` and works out the rules it sets. The
 * reader is lenient on purpose: a file with mistakes is never an error, what can
 * be read is used and each mistake comes back as a sentence, because a check run
 * that fails on a typo in a configuration file would be worse than the typo.
 */
export class SuiteConfig {
  /** The file names looked for in the root of a repository, in the order they are tried. */
  public readonly files: readonly string[] = CONFIG_FILES;
  readonly #addresses: AddressReader;
  readonly #catalogue: Catalogue;
  readonly #ruleSets: Readonly<Record<string, RuleSet>>;

  /**
   * Make the reader.
   *
   * @param addresses - tells which addresses can be a site
   * @param catalogue - the checks and rule sets a file can name
   */
  public constructor(addresses: AddressReader, catalogue: Catalogue) {
    this.#addresses = addresses;
    this.#catalogue = catalogue;
    this.#ruleSets = ruleSetBuilder.ruleSetsOf(catalogue);
  }

  /**
   * Reads a configuration file. YAML and JSON both work (JSON is YAML).
   *
   * @param text - the file's text
   * @param path - the file's name, for the problem sentences
   * @returns the configuration; never throws, a file that cannot be read gives
   * a configuration that says nothing and a problem that says why
   */
  public parseConfig(text: string, path: string): LoadedConfig {
    const read = (() => {
      try {
        return { raw: parse(text) as unknown };
      } catch (error) {
        return { error };
      }
    })();
    if ('error' in read) {
      const reason = String(
        read.error instanceof Error ? read.error.message : read.error,
      );
      return empty(path, [
        `${path} could not be read: ${reason.split('\n', 1)[0] ?? reason}`,
      ]);
    }
    const { raw } = read;
    if (raw === null || raw === undefined) {
      return empty(path, []);
    }
    const mapping = JsonObject.safeParse(raw);
    if (!mapping.success) {
      return empty(path, [`${path} must be a mapping of settings.`]);
    }
    const record = mapping.data;
    const topProblems = strayKeys(record, TOP_KEYS, ` in ${path}`);
    const parsed = ConfigModel.schema.safeParse(record);
    if (!parsed.success) {
      return empty(path, [
        ...topProblems,
        ...parsed.error.issues.map(
          (issue) =>
            `${path}: ${issue.path.join('.') || 'the file'} ${issue.message.toLowerCase()}.`,
        ),
      ]);
    }
    const config = parsed.data;
    const named = Object.entries(config.environments ?? {}).map(
      ([name, overlay]) => ({
        name,
        overlay,
        environment: ENVIRONMENTS.find((known) => known === name),
      }),
    );
    const environments: Partial<Record<Environment, Overlay>> =
      Object.fromEntries(
        named.flatMap(({ overlay, environment }) =>
          environment
            ? [
                [
                  environment,
                  {
                    extends: namesOf(overlay.extends),
                    rules: overlay.rules ?? {},
                  },
                ] as const,
              ]
            : [],
        ),
      );
    const environmentProblems = named.flatMap(({ name, environment }) =>
      environment
        ? strayKeys(
            rawOverlay(record['environments'], name),
            OVERLAY_KEYS,
            ` in the ${name} environment of ${path}`,
          )
        : [
            `Unknown environment "${name}" in ${path}; use ${ENVIRONMENTS.join(' or ')}.`,
          ],
    );
    const deploymentProblems = strayKeys(
      JsonObject.safeParse(record['deployments']).data ?? {},
      DEPLOYMENT_KEYS,
      ` in deployments of ${path}`,
    );
    const sites = hostsOf(this.#addresses, config.sites ?? [], 'sites', path);
    const previews = previewsOf(this.#addresses, config.previews ?? {}, path);
    return {
      path,
      extends: namesOf(config.extends),
      rules: config.rules ?? {},
      environments,
      issues: config.issues ?? 'error',
      dispatch: config.dispatch ?? false,
      enabled: config.enabled ?? true,
      sites: sites.hosts,
      siteEnvironments: config.deployments?.environments ?? null,
      previews: previews.pairs,
      problems: [
        ...topProblems,
        ...environmentProblems,
        ...deploymentProblems,
        ...sites.problems,
        ...previews.problems,
      ],
    };
  }

  /**
   * The level a configuration value stands for. Like ESLint, a number (0, 1, 2)
   * or a one-item list works too (not a list in a list).
   *
   * @param value - what the file wrote
   * @returns the level, or undefined when the value is not one
   */
  public parseLevel(value: unknown): Level | undefined {
    if (Array.isArray(value)) {
      return value.length === 1 && !Array.isArray(value[0])
        ? this.parseLevel(value[0])
        : undefined;
    }
    if (value === true || value === 'on') {
      return 'on';
    }
    if (OFF_LEVELS.has(value)) {
      return 'off';
    }
    if (WARN_LEVELS.has(value)) {
      return 'warn';
    }
    if (ERROR_LEVELS.has(value)) {
      return 'error';
    }
    return undefined;
  }

  /**
   * The rules for a kind of deployment: the rule sets the file extends (the
   * recommended one when it says nothing), then its `rules`, then the changes
   * it makes for that environment. A later setting wins over an earlier one, and
   * a rule that names one check beats a group, whatever order they are written in.
   *
   * @param loaded - the file as read, or null when the repository has none
   * @param environment - the kind of deployment
   * @returns the rules and the mistakes found in the file
   */
  public resolveRules(
    loaded: LoadedConfig | null,
    environment: Environment,
  ): ResolvedRules {
    const catalogue = this.#catalogue;
    const ruleSets = this.#ruleSets;
    const extendWith = (named: string, where: string): Step => {
      const [name = named, pin] = named.split('@');
      const set = Object.hasOwn(ruleSets, name) ? ruleSets[name] : undefined;
      if (!set) {
        return {
          entries: [],
          problems: [`Unknown rule set "${name}" in ${where}.`],
        };
      }
      const version = pin === undefined ? undefined : Number(pin);
      if (version !== undefined && !Number.isInteger(version)) {
        return {
          entries: [],
          problems: [
            `Rule set "${named}" in ${where} has a version that is not a whole number.`,
          ],
        };
      }
      return {
        entries: Object.entries(set).filter(
          ([id]) =>
            version === undefined ||
            (catalogue.findCheck(id)?.since ?? 0) <= version,
        ),
        problems: [],
      };
    };
    const apply = (overlay: Overlay, where: string): Step => {
      const entries = Object.entries(overlay.rules);
      const groups = entries.filter(([id]) => !catalogue.isCheckId(id));
      const checks = entries.filter(([id]) => catalogue.isCheckId(id));
      const steps = [
        ...(overlay.extends ?? []).map((named) => extendWith(named, where)),
        ...[groups, checks].flat().map(([id, value]): Step => {
          const level = this.parseLevel(value);
          if (level === undefined) {
            return {
              entries: [],
              problems: [
                `Rule "${id}" in ${where} is set to ${JSON.stringify(value)}; use off, warn, error or on.`,
              ],
            };
          }
          if (catalogue.isCheckId(id)) {
            return { entries: [[id, level]], problems: [] };
          }
          if (id.includes(':') && catalogue.isGroup(id)) {
            return {
              entries: catalogue
                .checksInGroup(id)
                .map((check) => [check.id, level] as const),
              problems: [],
            };
          }
          return {
            entries: [],
            problems: [`Unknown rule "${id}" in ${where}.`],
          };
        }),
      ];
      return {
        entries: steps.flatMap((step) => step.entries),
        problems: steps.flatMap((step) => step.problems),
      };
    };
    const path = loaded?.path ?? 'the configuration';
    const overlay = loaded?.environments[environment];
    const applied = [
      apply(
        {
          extends: loaded?.extends ?? [DEFAULT_RULE_SET],
          rules: loaded?.rules ?? {},
        },
        path,
      ),
      ...(overlay
        ? [apply(overlay, `the ${environment} environment of ${path}`)]
        : []),
    ];
    const problems = [
      ...(loaded?.problems ?? []),
      ...applied.flatMap((step) => step.problems),
    ];
    const levels = new Map(
      [...new Map(applied.flatMap((step) => step.entries))].filter(
        ([, level]) => level !== 'off',
      ),
    );
    return {
      levels,
      issues: loaded?.issues ?? 'error',
      dispatch: loaded?.dispatch ?? false,
      enabled: loaded?.enabled ?? true,
      sites: loaded?.sites ?? [],
      siteEnvironments: loaded?.siteEnvironments ?? null,
      previews: loaded?.previews ?? [],
      problems,
      source: loaded?.path ?? null,
    };
  }
}
