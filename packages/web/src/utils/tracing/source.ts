import type { ContextTracing, TracingSource } from './types';

/**
 * Loads `cloudflare:workers`. Only the loaded module is remembered, never the
 * promise: a promise started in one request must not be waited on in another,
 * which the Workers runtime may never settle. The module is lazy because it
 * exists only in the Workers runtime, and a failure is remembered. The ignore
 * comments keep the app's bundlers from trying to resolve it.
 * @public
 */
export class WorkersTracingSource implements TracingSource {
  /** The tracing API once loaded; `null` where there is none. */
  private loaded: ContextTracing | null | undefined;

  /**
   * The tracing API, or null in plain Node.
   *
   * @returns the tracing API, or `null` where there is none
   */
  public async load(): Promise<ContextTracing | null> {
    if (this.loaded !== undefined) {
      return this.loaded;
    }
    return import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ 'cloudflare:workers'
    )
      .then((workers) => (this.loaded = workers.tracing))
      .catch(() => (this.loaded = null));
  }

  /**
   * The tracing API if it has loaded already, which lets context be set before a call returns.
   *
   * @returns the tracing API if it has loaded, `null` for none, `undefined` for not yet
   */
  public peek(): ContextTracing | null | undefined {
    return this.loaded;
  }
}
