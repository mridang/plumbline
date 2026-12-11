/**
 * @packageDocumentation
 *
 * The shape of a stored finding, and the guard that tells one read back from
 * storage. The reports module owns the storage; this keeps the suite's name
 * for them (see `differ.ts` for the comparison of two runs).
 */

export { isRunFinding as isStoredFinding } from '@/domain/modules/reports';
export type { RunFinding as StoredFinding } from '@/domain/modules/reports';
