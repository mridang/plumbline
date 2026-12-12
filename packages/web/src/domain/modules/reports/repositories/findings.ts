/**
 * @packageDocumentation
 *
 * The shape of a finding as a server run stores it, and the guard that tells
 * one read back from storage. The run history and the preview reports use it.
 */

/** One thing a run found. */
export interface RunFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** Recognises the findings stored with a run. */
export class RunFindings {
  /** Whether a value read back from storage is a finding as it was stored. */
  public isRunFinding(value: unknown): value is RunFinding {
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
}
