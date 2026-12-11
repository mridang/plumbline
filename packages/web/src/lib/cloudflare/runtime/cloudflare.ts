/**
 * @packageDocumentation
 *
 * The runtime of a Cloudflare Worker, read from the request's context.
 */

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { sink } from '@/utils/log';
import type { Runtime } from './runtime';

/**
 * The {@link Runtime} of a Cloudflare Worker, read from the request's context.
 *
 * @public
 */
export class CloudflareRuntime implements Runtime {
  /**
   * The full Cloudflare environment (bindings and secrets), typed via `env.d.ts`.
   *
   * @returns the Cloudflare environment
   */
  public env(): CloudflareEnv {
    return getCloudflareContext().env;
  }

  /**
   * The D1 database binding from the current Cloudflare context.
   *
   * @returns the D1 binding
   */
  public db(): D1Database {
    return getCloudflareContext().env.DB;
  }

  /**
   * Whether the D1 binding can be reached from the current request context.
   * False (not an error) when there is no Cloudflare context or no binding, so
   * health checks can report it.
   *
   * @returns `true` when the D1 binding can be reached from the current request context.
   */
  public isDatabaseBound(): boolean {
    try {
      return Boolean(this.db());
    } catch {
      return false;
    }
  }

  /**
   * Run work after the response has been sent, without blocking it. Failures
   * are swallowed (logged) because background work, such as embedding or cache
   * warming, must never turn a successful request into an error. Falls back to
   * a floating promise outside a Workers request (tests, scripts).
   *
   * @param work - the work to run
   */
  public runInBackground(work: Promise<unknown>): void {
    const guarded = (async () => {
      try {
        await work;
      } catch (error: unknown) {
        sink.error('background task failed', error);
      }
    })();
    try {
      getCloudflareContext().ctx.waitUntil(guarded);
    } catch {
      // No request context: the promise already runs; nothing to extend.
    }
  }
}

/**
 * The runtime the app uses.
 *
 * @public
 */
export const runtime: Runtime = new CloudflareRuntime();
