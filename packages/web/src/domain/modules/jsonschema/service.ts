/**
 * @packageDocumentation
 *
 * The JSON Schema of `plumbline.yaml`, for the editor: a repository's file
 * points at it (`# yaml-language-server: $schema=...`) and the editor then
 * completes the keys, lists every rule with what it checks, and underlines a
 * mistake as the reader would report it.
 *
 * It is built from the same definitions the reader uses, not written by hand:
 * the keys come from the reader's zod schema, the environments from the
 * reader's list, the rule sets and the rules from the catalogue, so a check or a
 * rule set added later shows up here with no change. The reader is lenient on
 * purpose (a typo in a file reports a problem and the rest is still used), so
 * this schema is the strict side of it: it refuses exactly what the reader
 * reports as a problem, and the tests hold the two to each other.
 */

import { z } from 'zod';

import { ENVIRONMENT_DOCS, EXAMPLES, LevelInput, SCHEMA_PATH } from './model';
import type { JsonSchema } from './model';
import type { Catalogue, ConfigFormat } from './ports';

/**
 * The schema of a piece of the reader's schema, without its own `$schema`.
 *
 * @param schema - a piece of the reader's zod schema
 * @returns its JSON Schema
 */
function jsonOf(schema: z.ZodType): JsonSchema {
  const generated = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
  }) as JsonSchema;
  return Object.fromEntries(
    Object.entries(generated).filter(([key]) => key !== '$schema'),
  );
}

/** The title and the help text the editor shows for a key of the file. */
type KeyNotes = ReadonlyMap<
  string,
  { readonly title: string; readonly text: string }
>;

/**
 * The title and help the editor shows for each key of the file.
 *
 * @param defaultRuleSet - the rule set a file with no `extends` starts from
 * @returns the documentation of each key, by key
 */
function keyNotes(defaultRuleSet: string): KeyNotes {
  return new Map(
    Object.entries({
      extends: {
        title: 'Rule sets',
        text: `The rule sets to start from, in order; a later one wins over an earlier one. Leave it out for ${defaultRuleSet}. An empty list starts from no rules at all.`,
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
}

/**
 * The schema of `extends`: one rule set, or a list of them.
 *
 * @param catalogue - the rule sets that can be named
 * @param notes - the help text of each key
 * @param defaultRuleSet - the rule set a file with no `extends` starts from
 * @returns the schema
 */
function extendsSchema(
  catalogue: Pick<Catalogue, 'ruleSets'>,
  notes: KeyNotes,
  defaultRuleSet: string,
) {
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
    title: notes.get('extends')?.title,
    description: notes.get('extends')?.text,
    default: defaultRuleSet,
    anyOf: [
      name,
      { type: 'array', items: name, uniqueItems: true, title: 'Rule sets' },
    ],
  };
}

/**
 * The schema of `rules`: every check of the catalogue, each with its level.
 *
 * @param catalogue - the checks that can be named
 * @param notes - the help text of each key
 * @returns the schema
 */
function rulesSchema(catalogue: Pick<Catalogue, 'checks'>, notes: KeyNotes) {
  return {
    title: notes.get('rules')?.title,
    description: notes.get('rules')?.text,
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

/**
 * The schema of what an environment can change: the same rule sets and rules, and nothing else.
 *
 * @returns the schema
 */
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

/**
 * The schema of `environments`: the kinds of deployment there are.
 *
 * @param notes - the help text of each key
 * @param environments - the kinds of deployment
 * @returns the schema
 */
function environmentsSchema(notes: KeyNotes, environments: readonly string[]) {
  return {
    title: notes.get('environments')?.title,
    description: notes.get('environments')?.text,
    type: 'object',
    properties: Object.fromEntries(
      environments.map((name) => [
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

/**
 * The schema of `sites`: https addresses or host names, each one a site.
 *
 * @param notes - the help text of each key
 * @returns the schema
 */
function sitesSchema(notes: KeyNotes) {
  return {
    title: notes.get('sites')?.title,
    description: notes.get('sites')?.text,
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

/**
 * The schema of `deployments`: which environments are sites.
 *
 * @param notes - the help text of each key
 * @returns the schema
 */
function deploymentsSchema(notes: KeyNotes) {
  return {
    title: notes.get('deployments')?.title,
    description: notes.get('deployments')?.text,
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

/**
 * The schema of `previews`: environment-name patterns and the site each is compared with.
 *
 * @param notes - the help text of each key
 * @returns the schema
 */
function previewsSchema(notes: KeyNotes) {
  return {
    title: notes.get('previews')?.title,
    description: notes.get('previews')?.text,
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

/**
 * Builds the JSON Schema of the configuration file from the reader's own
 * definitions, so a key or a check added later shows up with no change here.
 */
export class ConfigSchema {
  readonly #format: ConfigFormat;
  readonly #notes: KeyNotes;

  /**
   * Make the builder.
   *
   * @param format - what the reader takes: its file names, environments, keys and default rule set
   */
  public constructor(format: ConfigFormat) {
    this.#format = format;
    this.#notes = keyNotes(format.defaultRuleSet);
  }

  /**
   * The keys of the file that have no help written for them yet; the tests keep this empty.
   *
   * @returns the keys without help
   */
  public undocumentedKeys(): string[] {
    return [
      ...Object.keys(this.#format.keys),
      ...Object.keys(this.#format.overlayKeys),
    ].filter((key) => !this.#notes.has(key));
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
      Object.entries(this.#format.keys).map(([key, type]) => {
        const own = OWN.get(key);
        return [
          key,
          own
            ? { $ref: own }
            : {
                title: this.#notes.get(key)?.title,
                description: this.#notes.get(key)?.text,
                ...jsonOf(type),
              },
        ];
      }),
    );
    return {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `${siteUrl}${SCHEMA_PATH}`,
      title: 'plumbline.yaml',
      description: `The rules Plumbline checks a repository's sites with (${this.#format.files.join(', ')}, in the root of the repository). Everything is optional: with no file, a site gets ${this.#format.defaultRuleSet}.`,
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
        extends: extendsSchema(
          catalogue,
          this.#notes,
          this.#format.defaultRuleSet,
        ),
        rules: rulesSchema(catalogue, this.#notes),
        overlay: overlaySchema(),
        environments: environmentsSchema(
          this.#notes,
          this.#format.environments,
        ),
        sites: sitesSchema(this.#notes),
        deployments: deploymentsSchema(this.#notes),
        previews: previewsSchema(this.#notes),
      },
    };
  }
}
