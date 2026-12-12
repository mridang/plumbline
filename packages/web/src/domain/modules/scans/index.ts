/**
 * @packageDocumentation
 *
 * Starting a scan from the page: reading the address, the cooldown, the signed
 * scan id and the scanner container.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import { ScansService } from '@/domain/modules/scans';
 * ```
 */

export { ScansService } from './service';
export { ScannerError } from './scanner-client';
export type { ScanClaim } from './token';
export {
  secondsUntilNextRun,
  waitMessage,
  MANUAL_RUN_INTERVAL_SECONDS,
  formatCountdown,
  nextRunAt,
  secondsLeft,
} from './limits/manual-run';
export type { HintInfo, HintOutcome, Finding, FindingLink } from './outcome';
export { INTERACTIVE_SHARDS } from './scanner-client';
export { ScannerService } from './collector';
export { ScanFailedError, SiteUnreachableError } from './errors';
export { JOBS_PATH } from './scanner';
export type { ScanOutcome, ScanResult } from './scanner';
export type { Deployment, ScanJob, SuiteJob } from './model';
export type { ScannerNamespace } from './scanner-client';
