/**
 * @packageDocumentation
 *
 * The shape of a stored finding, and the guard that tells one read back from
 * storage. The repositories use it, so it stays a plain module (see
 * `differ.ts` for the comparison of two runs).
 */

/** One thing a run found. */
export interface StoredFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** Whether a value read back from storage is a finding as it was stored. */
export function isStoredFinding(value: unknown): value is StoredFinding {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const hasId = 'id' in value && typeof value.id === 'string';
  const hasMessage = 'message' in value && typeof value.message === 'string';
  const hasSeverity =
    'severity' in value &&
    typeof value.severity === 'string' &&
    ['error', 'warning', 'hint'].includes(value.severity);
  return hasId && hasMessage && hasSeverity;
}
