/**
 * @packageDocumentation
 *
 * Runs work after the response has been sent, without making the response wait.
 */

/**
 * Runs work after the response has been sent.
 *
 * @public
 */
export interface Background {
  /**
   * Run work after the response, without blocking it.
   *
   * @param work - the work to run after the response
   */
  runInBackground(work: Promise<unknown>): void;
}
