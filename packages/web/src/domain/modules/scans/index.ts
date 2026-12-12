/**
 * @packageDocumentation
 *
 * Running scans in the scanner container. The scanner is a container behind
 * a Durable Object namespace; this module starts a scan of a page and passes
 * the container's stream of JSON lines on, reads that stream into the
 * outcome of each check, names the jobs the scan queue hands out, and runs
 * each job in a scanner object of its own. It also holds what a scan hands
 * the page (the description of each hint and what became of it) and the
 * errors a scan ends with.
 *
 * Reading the address, the cooldown and the signed scan id are the targets,
 * cooldown and tokens modules. This module needs only the scanner namespace,
 * which comes in through the `ScannerNamespace` port. Other code imports it
 * only through this barrel and gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { ScannerService } from '@/domain/modules/scans';
 * import { services } from '@/domain/services';
 *
 * const response = await services().scans.run('https://example.com/');
 * const result = await new ScannerService().collectScan(response.body!);
 * ```
 */

export { ScannerService, ScansService } from './service';
export {
  INTERACTIVE_SHARDS,
  JOBS_PATH,
  ScanFailedError,
  ScannerError,
  SiteUnreachableError,
} from './model';
export type {
  Deployment,
  Finding,
  FindingLink,
  HintInfo,
  HintOutcome,
  ScanJob,
  ScanOutcome,
  ScanResult,
  SuiteJob,
} from './model';
export type { ScannerNamespace } from './ports';
