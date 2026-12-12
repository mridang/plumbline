/**
 * @packageDocumentation
 *
 * The hints webhint ships itself, and how much of each plumbline's own
 * checks cover: fully, in part or not at all. The table is written by hand
 * from webhint's hint packages and changes when webhint does; the pages that
 * explain what plumbline leaves to webhint list it.
 *
 * The module needs nothing from other modules. Other code imports it only
 * through this barrel.
 *
 * @example
 * ```ts
 * import { STOCK_HINTS, StockService } from '@/domain/modules/stock';
 *
 * const covered = new StockService().countByStatus('covered');
 * const total = STOCK_HINTS.length;
 * ```
 */

export { StockService } from './service';
export { STOCK_HINTS } from './model';
export type { StockStatus } from './model';
