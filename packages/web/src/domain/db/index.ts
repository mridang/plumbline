/**
 * @packageDocumentation
 *
 * The database: the Drizzle client, bound to the schema every area contributes
 * (`schema.ts`). Each area keeps its own tables and repositories; this package
 * only builds the client.
 */

export { createDatabase, getDatabase } from './client';
export type { Database } from './client';
export type { User } from '@/domain/auth';
