/**
 * @packageDocumentation
 *
 * Reading the address of a scan out of what someone typed. A person may type
 * a bare domain, a domain with a path or a full URL; this module turns each
 * into one absolute web address, refuses anything that is not a public one
 * with a sentence that says why, and puts every address in a canonical form
 * so that one page typed two ways is one page.
 *
 * The module needs nothing from other modules. Other code imports it only
 * through this barrel and gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const target = services().targets.read('Example.com/a//b?utm_source=x');
 * if (target.ok) {
 *   console.log(target.url.href);
 * }
 * ```
 */

export { TargetsService } from './service';
export type { ScanRequest, Target } from './model';
