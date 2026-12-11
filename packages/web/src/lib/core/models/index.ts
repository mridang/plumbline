/**
 * @packageDocumentation
 *
 * The models: the shapes of the data the code passes around, and the errors
 * that go with them. A model is a class that declares its fields once, as zod
 * schemas, and checks data against them. `Model` builds the class, `ModelError`
 * is what a failed `parse` throws, and `isoDate` is the codec for a date on the
 * wire.
 *
 * `model` holds `Model` and its types, `error` holds `ModelError` and the shape
 * of one issue, and `date` holds `isoDate`.
 *
 * ```ts
 * import { z } from 'zod';
 * import { Model, isoDate } from '@/lib/core';
 *
 * class Check extends Model({ host: z.string(), checkedAt: isoDate }) {}
 *
 * const check = Check.parse({
 *   host: 'app.example.com',
 *   checkedAt: '2026-12-11T09:30:00.000Z',
 * });
 * check.checkedAt.getUTCFullYear(); // 2026
 * JSON.stringify(check); // checkedAt is written back as an ISO string
 * ```
 */
export { Model } from './model';
export type { ModelOptions } from './types';
export type {
  ModelClass,
  ModelDefinition,
  ModelFields,
  ModelInstance,
  ModelWire,
} from './model';
export { ModelError } from './error';
export type { ModelIssue } from './error';
export { isoDate } from './date';
