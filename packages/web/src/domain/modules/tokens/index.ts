/**
 * @packageDocumentation
 *
 * A scan's signed id. Starting a scan from the page hands out an id that
 * carries the address and the moment the scan ends, signed with the app's
 * `SCAN_SECRET`; only a holder of a live id may have the scanner run it.
 * Nothing is stored, because the id carries everything and the signature
 * proves the app issued it.
 *
 * The module needs nothing from other modules. Other code imports it only
 * through this barrel and gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { tokens } = services();
 * const { id } = await tokens.issue('https://example.com/');
 * const claim = await tokens.read(id);
 * ```
 */

export { TokensService } from './service';
export type { ScanClaim } from './model';
