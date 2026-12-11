/**
 * @packageDocumentation
 *
 * The failures of a scan.
 */

/** The scanner could not be reached, or the site could not be scanned. */
export class ScanFailedError extends Error {
  public constructor(detail: string) {
    super(detail);
    this.name = 'ScanFailedError';
  }
}

/** The scanner ran, and the site did not answer it. Anything else that goes wrong is the scanner's trouble, not the site's. */
export class SiteUnreachableError extends ScanFailedError {
  public constructor(detail: string) {
    super(detail);
    this.name = 'SiteUnreachableError';
  }
}
