/**
 * @packageDocumentation
 *
 * What the JSON Schema module needs from outside it: the catalogue of checks
 * and rule sets that the schema lists, and the definition of the file the
 * reader takes, so the schema is built from the same keys, environments and
 * file names. The composition root satisfies each port from the config
 * module and the checks module.
 */

import type { z } from 'zod';

/** One check of the catalogue, as far as the schema lists it. */
export interface CatalogueCheck {
  /** The rule's id, which a file uses as the key. */
  readonly id: string;
  /** What the editor shows as the rule's title. */
  readonly name: string;
  /** What the editor shows as the rule's help. */
  readonly description: string;
}

/** One rule set of the catalogue. */
export interface CatalogueRuleSet {
  /** The name a file extends, such as `plumbline:recommended`. */
  readonly id: string;
  /** What the editor shows as the rule set's help. */
  readonly description: string;
}

/** The checks and rule sets a configuration file can name. */
export interface Catalogue {
  /** Every check, in catalogue order. */
  readonly checks: readonly CatalogueCheck[];
  /** Every rule set. */
  readonly ruleSets: readonly CatalogueRuleSet[];
}

/** What the reader of `plumbline.yaml` takes, which the schema is built from. */
export interface ConfigFormat {
  /** The file names looked for in the root of a repository. */
  readonly files: readonly string[];
  /** The kinds of deployment a file can change rules for. */
  readonly environments: readonly string[];
  /** The zod type of each top-level key of a file. */
  readonly keys: Readonly<Record<string, z.ZodType>>;
  /** The keys an environment can set. */
  readonly overlayKeys: Readonly<Record<string, z.ZodType>>;
  /** The rule set a file with no `extends` starts from. */
  readonly defaultRuleSet: string;
}
