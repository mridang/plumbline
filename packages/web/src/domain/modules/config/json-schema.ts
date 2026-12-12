/**
 * @packageDocumentation
 *
 * The JSON Schema of `plumbline.yaml`, for the editor: a repository's file
 * points at it (`# yaml-language-server: $schema=…`) and the editor then
 * completes the keys, lists every rule with what it checks, and underlines a
 * mistake as the reader (`config.ts`, `rules.ts`) would report it.
 *
 * It is built from the same definitions the reader uses, not written by hand:
 * the keys come from the reader's zod schema, the environments from
 * `ENVIRONMENTS`, the rule sets from the catalogue (`checks/sets.ts`) and the rules from the
 * catalogue of checks, so a check or a rule set added later shows up here with
 * no change. The reader is lenient on purpose (a typo in a file reports a
 * problem and the rest is still used), so this schema is the strict side of
 * it: it refuses exactly what the reader reports as a problem, and the tests
 * hold the two to each other.
 */

import { z } from 'zod';

import {
  CONFIG_FILES,
  ConfigModel,
  ENVIRONMENTS,
  OverlayModel,
} from './parser';
import { DEFAULT_RULE_SET } from './rules';
import type { Catalogue } from './ports';

/** Where the schema is served, and so its `$id`. */
export const SCHEMA_PATH = '/schemas/plumbline.schema.json';

/** A JSON Schema, or a piece of one. */
export type JsonSchema = Record<string, unknown>;

/** The words a level can be written as. */
const LEVEL_WORDS = ['off', 'on', 'warn', 'warning', 'error'] as const;

/** A level as one value: a word, a boolean (`true` is on, `false` is off) or an ESLint-style number. */
const LevelScalar = z.union([
  z.enum(LEVEL_WORDS),
  z.boolean(),
  z.literal([0, 1, 2]),
  z.literal(['0', '1', '2']),
]);

/** What `parseLevel` takes: a level, or a list of exactly one level (as ESLint writes `["error", {…}]`). */
const LevelInput = z.union([LevelScalar, z.tuple([LevelScalar])]);

/** The schema of a piece of the reader's schema, without its own `$schema`. */
function jsonOf(schema: z.ZodType): JsonSchema {
  const generated = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
  }) as JsonSchema;
  return Object.fromEntries(
    Object.entries(generated).filter(([key]) => key !== '$schema'),
  );
}

/** The title and help the editor shows for a key of the file. */
const KEY_DOCS = new Map(
  Object.entries({
    extends: {
      title: 'Rule sets',
      text: `The rule sets to start from, in order; a later one wins over an earlier one. Leave it out for ${DEFAULT_RULE_SET}. An empty list starts from no rules at all.`,
    },
    rules: {
      title: 'Rules',
      text: 'Changes to single rules, applied after the rule sets. A rule is a check of the catalogue; a rule that is in no rule set is off until it is turned on here.',
    },
    issues: {
      title: 'Issues',
      text: 'Which findings open a GitHub issue on the live site: only errors (the default), errors and warnings, or none.',
    },
    dispatch: {
      title: 'Repository dispatch',
      text: 'Send a repository_dispatch event after each run (plumbline.checked, and plumbline.failed when there are errors), so a workflow can react.',
    },
    enabled: {
      title: 'Enabled',
      text: 'Set to false to turn every check of this repository off: deployments and pushes are not checked, the schedule skips its sites, and its open Plumbline issues are closed with a note. Read from the default branch; set it back to true (or remove it) and checks resume with the next deployment or push of this file. Default: true.',
    },
    sites: {
      title: 'Sites',
      text: 'Addresses to check as the sites of this repository, in addition to the ones its deployments report (the environment_url of a deployment). Use it when a deployment reports no address, or to name a site by hand. Each is an https address or a host name; an address on GitHub or a package registry is refused.',
    },
    deployments: {
      title: 'Deployments',
      text: 'How the successful deployments of this repository become sites.',
    },
    previews: {
      title: 'Previews',
      text: "Which live site a preview is compared with, so a pull request fails the check only for problems it adds. Each key is an environment name (a * matches any run of characters), each value the host of a site of this repository. Without a match, the repository's only site is used, then the site whose environment name is the preview's with words like preview, pr and staging taken away; with none, the preview is judged on its own.",
    },
    environments: {
      title: 'Environments',
      text: 'Changes for one kind of deployment, applied after everything above: production is the live site, preview is a preview of a branch or pull request.',
    },
  }),
);

/** What each environment is, for the editor. */
const ENVIRONMENT_DOCS = new Map(
  Object.entries({
    production: 'The live site.',
    preview: 'A preview of a branch or a pull request.',
  }),
);

/** Files that show what a file looks like, checked against the reader by the tests and shown in the editor's completion. */
export const EXAMPLES: readonly JsonSchema[] = [
  {
    extends: 'plumbline:recommended',
    rules: { 'seo-viewport': 'error', 'technical-lazy-loading': 'off' },
  },
  { enabled: false },
  {
    sites: ['https://api.example.com', 'https://app.example.com'],
    deployments: { environments: ['production', 'prd_*'] },
    previews: { 'pr-*': 'app.example.com' },
  },
  {
    extends: ['plumbline:advanced'],
    issues: 'warning',
    dispatch: true,
    environments: { preview: { rules: { 'seo-http-status': 'warn' } } },
  },
];

/** The schema of `extends`: one rule set, or a list of them. */
function extendsSchema(catalogue: Pick<Catalogue, 'ruleSets'>) {
  const name = {
    title: 'A rule set',
    anyOf: [
      {
        oneOf: catalogue.ruleSets.map((set) => ({
          const: set.id,
          description: set.description,
        })),
      },
      {
        type: 'string',
        pattern: '^plumbline:[a-z0-9/-]+@[0-9]+$',
        title: 'A rule set pinned to a catalogue version',
        description:
          'A rule set followed by @ and a catalogue version, such as plumbline:recommended@1: only the checks that were in the catalogue by then.',
      },
    ],
  };
  return {
    title: KEY_DOCS.get('extends')?.title,
    description: KEY_DOCS.get('extends')?.text,
    default: DEFAULT_RULE_SET,
    anyOf: [
      name,
      { type: 'array', items: name, uniqueItems: true, title: 'Rule sets' },
    ],
  };
}

/** The schema of `rules`: every check of the catalogue, each with its level. */
function rulesSchema(catalogue: Pick<Catalogue, 'checks'>) {
  return {
    title: KEY_DOCS.get('rules')?.title,
    description: KEY_DOCS.get('rules')?.text,
    type: 'object',
    properties: Object.fromEntries(
      catalogue.checks.map((check) => [
        check.id,
        {
          $ref: '#/$defs/level',
          title: check.name,
          description: check.description,
        },
      ]),
    ),
    patternProperties: {
      '^(section|tag|target|tier|source|control):.+$': {
        $ref: '#/$defs/level',
        title: 'A group of rules',
        description:
          'Every rule of a section, tag, target, tier, source or control, such as tag:seo. A rule named on its own wins over its group.',
      },
    },
    additionalProperties: false,
  };
}

/** The schema of what an environment can change: the same rule sets and rules, and nothing else. */
function overlaySchema() {
  return {
    type: 'object',
    properties: {
      extends: { $ref: '#/$defs/extends' },
      rules: { $ref: '#/$defs/rules' },
    },
    additionalProperties: false,
  };
}

/** The schema of `environments`: the kinds of deployment there are. */
function environmentsSchema() {
  return {
    title: KEY_DOCS.get('environments')?.title,
    description: KEY_DOCS.get('environments')?.text,
    type: 'object',
    properties: Object.fromEntries(
      ENVIRONMENTS.map((name) => [
        name,
        {
          $ref: '#/$defs/overlay',
          title: name,
          description: ENVIRONMENT_DOCS.get(name) ?? 'A kind of deployment.',
        },
      ]),
    ),
    additionalProperties: false,
  };
}

/** The schema of `sites`: https addresses or host names, each one a site. */
function sitesSchema() {
  return {
    title: KEY_DOCS.get('sites')?.title,
    description: KEY_DOCS.get('sites')?.text,
    type: 'array',
    items: {
      type: 'string',
      title: 'A site',
      description:
        'An https address or a host name, such as https://api.example.com.',
      pattern: String.raw`^(https://)?[^/\s:@]+(/.*)?$`,
    },
    uniqueItems: true,
  };
}

/** The schema of `deployments`: which environments are sites. */
function deploymentsSchema() {
  return {
    title: KEY_DOCS.get('deployments')?.title,
    description: KEY_DOCS.get('deployments')?.text,
    type: 'object',
    properties: {
      environments: {
        title: 'Environments that are sites',
        description:
          'Environment names, or patterns with * for any run of characters and ? for one, whose successful deployments are sites. Leave it out for every environment that is not a preview. Matching ignores case.',
        type: 'array',
        items: { type: 'string', minLength: 1 },
        uniqueItems: true,
      },
    },
    additionalProperties: false,
  };
}

/** The schema of `previews`: environment-name patterns and the site each is compared with. */
function previewsSchema() {
  return {
    title: KEY_DOCS.get('previews')?.title,
    description: KEY_DOCS.get('previews')?.text,
    type: 'object',
    additionalProperties: {
      type: 'string',
      title: 'The host of a site',
      description:
        'The host of a site of this repository, such as app.example.com.',
    },
  };
}

/** The keys that need more than the reader's own type, built above. */
const OWN = new Map(
  Object.entries({
    extends: '#/$defs/extends',
    rules: '#/$defs/rules',
    environments: '#/$defs/environments',
    sites: '#/$defs/sites',
    deployments: '#/$defs/deployments',
    previews: '#/$defs/previews',
  }),
);

/** Builds the JSON Schema of the configuration file. */
export class ConfigSchema {
  /** The keys of the file that have no help written for them yet; the tests keep this empty. */
  public undocumentedKeys(): string[] {
    return [
      ...Object.keys(ConfigModel.schema.shape),
      ...Object.keys(OverlayModel.schema.shape),
    ].filter((key) => !KEY_DOCS.has(key));
  }

  /**
   * The schema of `plumbline.yaml` (and `plumbline.yml` and `plumbline.json`,
   * which are read the same way). Keys the reader takes that need no more than
   * their type, such as `issues` and `dispatch`, are generated straight from its
   * zod schema.
   *
   * @param catalogue - the checks and rule sets the schema lists
   * @param siteUrl - the app's public address, which the schema is served from
   * @returns the schema
   */
  public buildSchema(
    catalogue: Pick<Catalogue, 'checks' | 'ruleSets'>,
    siteUrl: string,
  ) {
    const properties = Object.fromEntries(
      Object.entries(ConfigModel.schema.shape).map(([key, type]) => {
        const own = OWN.get(key);
        return [
          key,
          own
            ? { $ref: own }
            : {
                title: KEY_DOCS.get(key)?.title,
                description: KEY_DOCS.get(key)?.text,
                ...jsonOf(type),
              },
        ];
      }),
    );
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `${siteUrl}${SCHEMA_PATH}`,
      title: 'plumbline.yaml',
      description: `The rules Plumbline checks a repository's sites with (${CONFIG_FILES.join(', ')}, in the root of the repository). Everything is optional: with no file, a site gets ${DEFAULT_RULE_SET}.`,
      type: 'object',
      properties,
      additionalProperties: false,
      examples: EXAMPLES,
      $defs: {
        level: {
          title: 'Level',
          description:
            'off turns the rule off; warn and error report everything it finds as that severity; on reports each finding with the severity the check gave it. true, false, 0, 1 and 2 work too, as in ESLint.',
          ...jsonOf(LevelInput),
        },
        extends: extendsSchema(catalogue),
        rules: rulesSchema(catalogue),
        overlay: overlaySchema(),
        environments: environmentsSchema(),
        sites: sitesSchema(),
        deployments: deploymentsSchema(),
        previews: previewsSchema(),
      },
    };
  }
}
