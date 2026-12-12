/**
 * @packageDocumentation
 *
 * The JSON Schema of `plumbline.yaml`, served at `/schemas/plumbline.schema.json`
 * for editors: a repository's file points at it and the editor completes the
 * keys, lists every rule with what it checks, and underlines a mistake the way
 * the reader would report it. It is built from the reader's own definitions
 * (its keys, environments and file names) and from the catalogue, so a check or
 * a rule set added later shows up with no change here.
 *
 * The module owns no tables and imports no other module: the catalogue and the
 * reader's definition come in through ports. The composition root builds the
 * schema once and exports it as `configSchema`.
 *
 * @example
 * ```ts
 * import { configSchema, configCatalogue } from '@/domain/services';
 *
 * const schema = configSchema.buildSchema(configCatalogue, 'https://plumbline.dev');
 * ```
 */

export { ConfigSchema } from './service';
export { SCHEMA_PATH } from './model';
export type {
  Catalogue,
  CatalogueCheck,
  CatalogueRuleSet,
  ConfigFormat,
} from './ports';
