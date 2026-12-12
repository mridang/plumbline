/**
 * @packageDocumentation
 *
 * The one failure the queue itself raises.
 */

/** The scanner could not be reached, or the site could not be scanned. */
export class ScanFailedError extends Error {
  public constructor(detail: string) {
    super(detail);
    this.name = 'ScanFailedError';
  }
}
