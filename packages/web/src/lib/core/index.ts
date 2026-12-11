/**
 * @packageDocumentation
 *
 * The core library: the shared base that every other library builds on. It holds the models, which are the shapes of the data the code passes around, and the errors that go with them.
 *
 * ## What a model is
 *
 * A model is a class that declares the shape of some data, such as a domain with an id and a host. The shape is written once, as Zod schemas, and the class checks data against it. A model is read-only: once `parse` has built one, nothing can change its fields.
 *
 * ## The contract
 *
 * Every model follows the same four rules.
 *
 * - `X.parse(data)` takes data of unknown type, usually from JSON, and returns an instance of `X`. The instance is frozen and fully typed, so `domain.host` is a `string`, and any methods the subclass adds are there too.
 * - When the data does not fit, `parse` throws a `ModelError`. Its `issues` list says which field is wrong and why, for each field, not only the first.
 * - `X.schema` is the Zod schema of the wire form. Pass it to `z.toJSONSchema(X.schema, { io: 'input' })` to get JSON Schema.
 * - `x.toJSON()` gives the wire form, so `JSON.stringify(x)` writes the same shape that `parse` reads.
 *
 * Dates use `isoDate`. In code a field is a `Date`. On the wire it is an ISO 8601 string in UTC, and `parse` rejects a string that is not a real instant.
 *
 * ## Limits
 *
 * `Object.freeze` only freezes the instance. A `Date` field can still be changed with `setTime`, and an array or object field can still be changed in place. A subclass may add methods and its own fields, but must not reuse the name of a field in the definition, because the parsed value is copied over it.
 *
 * ## Example
 *
 * ```ts
 * import { z } from 'zod';
 * import { Model, ModelError, isoDate } from '@/lib/core';
 *
 * class Domain extends Model({
 *   id: z.uuid(),
 *   host: z.string(),
 *   checkedAt: isoDate,
 * }) {
 *   public isSecure(): boolean {
 *     return this.host.endsWith('.example.com');
 *   }
 * }
 *
 * const domain = Domain.parse({
 *   id: '0b6b2a3e-6a4e-4d8e-9d5a-2f1c7e9a4b10',
 *   host: 'app.example.com',
 *   checkedAt: '2026-12-11T09:30:00.000Z',
 * });
 * domain.checkedAt.getUTCFullYear(); // 2026
 * domain.isSecure(); // true
 * JSON.stringify(domain); // the checkedAt field is written back as a string
 *
 * try {
 *   Domain.parse({ id: 'not-a-uuid', host: 42, checkedAt: 'yesterday' });
 * } catch (error) {
 *   if (error instanceof ModelError) {
 *     error.issues; // one entry each for id, host and checkedAt
 *   }
 * }
 * ```
 */
export { Model } from './models/model';
export type {
  ModelClass,
  ModelOptions,
  ModelDefinition,
  ModelFields,
  ModelInstance,
  ModelWire,
} from './models/model';
export { ModelError } from './models/error';
export type { ModelIssue } from './models/error';
export { isoDate } from './models/date';
export type {
  Assets,
  Background,
  CacheProvider,
  Channel,
  Database,
  Limiter,
  Origin,
  Queue,
} from './platform';
