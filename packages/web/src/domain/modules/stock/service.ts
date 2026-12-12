/**
 * @packageDocumentation
 *
 * Questions about the stock hints that the pages ask: how many of them
 * plumbline covers fully, in part or not at all.
 */

import { STOCK_HINTS } from './model';
import type { StockStatus } from './model';

/**
 * Answers questions about webhint's own hints and how much of each the
 * checks of plumbline cover.
 */
export class StockService {
  /**
   * How many stock hints have a coverage status.
   *
   * @param status - covered, partial or not covered
   * @returns the count
   */
  public countByStatus(status: StockStatus): number {
    return STOCK_HINTS.filter((hint) => hint.status === status).length;
  }
}
