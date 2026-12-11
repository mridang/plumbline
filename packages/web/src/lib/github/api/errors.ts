/**
 * @packageDocumentation
 *
 * Why a request to GitHub failed.
 */

/** Why a request to GitHub failed. */
export class GitHubError extends Error {
  /**
   * Make the error.
   *
   * @param message - what went wrong
   * @param status - the HTTP status GitHub answered
   */
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

/** A file is longer than the most the caller would read. */
export class TooLargeError extends Error {
  /**
   * Make the error.
   *
   * @param path - the file that was too long
   */
  constructor(readonly path: string) {
    super(`${path} is longer than the limit`);
    this.name = 'TooLargeError';
  }
}
