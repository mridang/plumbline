/**
 * @packageDocumentation
 *
 * What the JSON Schema of `plumbline.yaml` is built from besides the reader's
 * own models: where it is served, the words a level can be written as, the help
 * the editor shows for each environment and the example files it offers.
 */

import { z } from 'zod';

/** Where the schema is served, and so its `$id`. */
export const SCHEMA_PATH = '/schemas/plumbline.schema.json';

/** A JSON Schema, or a piece of one. */
export type JsonSchema = Record<string, unknown>;

/** The words a level can be written as. */
export const LEVEL_WORDS = ['off', 'on', 'warn', 'warning', 'error'] as const;

/** A level as one value: a word, a boolean (`true` is on, `false` is off) or an ESLint-style number. */
const LevelScalar = z.union([
  z.enum(LEVEL_WORDS),
  z.boolean(),
  z.literal([0, 1, 2]),
  z.literal(['0', '1', '2']),
]);

/** What `parseLevel` takes: a level, or a list of exactly one level (as ESLint writes `["error", {…}]`). */
export const LevelInput = z.union([LevelScalar, z.tuple([LevelScalar])]);

/** What each environment is, for the editor. */
export const ENVIRONMENT_DOCS = new Map(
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
