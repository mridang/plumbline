/**
 * @packageDocumentation
 *
 * What the app needs from the platform it runs on, as an interface.
 */

/**
 * What the app needs from the platform it runs on.
 *
 * @public
 */
export interface Runtime {
  /**
   * The full Cloudflare environment (bindings and secrets), typed via `env.d.ts`.
   *
   * @returns the Cloudflare environment
   */
  env(): CloudflareEnv;
  /**
   * The D1 database binding of the current request.
   *
   * @returns the D1 binding
   */
  db(): D1Database;
  /**
   * Whether the D1 binding can be reached from the current request context.
   * False (not an error) when there is no context or no binding, so health
   * checks can report it.
   *
   * @returns `true` when the D1 binding can be reached from the current request context.
   */
  isDatabaseBound(): boolean;
  /**
   * Run work after the response has been sent, without blocking it.
   *
   * @param work - the work to run after the response
   */
  runInBackground(work: Promise<unknown>): void;
}
