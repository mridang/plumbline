/**
 * @packageDocumentation
 *
 * Application context for Workers Issues. Cloudflare shows the attributes set
 * on the invocation's root span next to an error, so an error can say who and
 * what it affected. Everything here is best effort: where there is no Workers
 * runtime (plain Node, tests) or no active span, it does nothing, and it never
 * throws.
 *
 * Only plain facts go in: an internal user number, the kind of sign-in, a
 * fixed reason code. Never an email address, a name, an address, a cookie, a
 * token, a code or any text from a request or from Google.
 */

/**
 * What a span attribute may hold.
 *
 * @public
 */
export type ContextValue = string | number | boolean;

/**
 * Attributes to set; those left undefined are dropped.
 *
 * @public
 */
export type ContextAttributes = Readonly<
  Record<string, ContextValue | undefined>
>;

/** The part of a Workers span this file uses. */
interface ContextSpan {
  /**
   * Set one attribute on the span.
   *
   * @param key - the attribute name
   * @param value - the attribute value
   */
  setAttribute(key: string, value: ContextValue): void;
  /**
   * Record an error on the span.
   *
   * @param exception - the error, as its name and message
   * @param exception.name - the error's name, which Issues groups by
   * @param exception.message - the error's message
   */
  recordException(exception: {
    /** The error's name, which Issues groups by. */
    name: string;
    /** The error's message. */
    message: string;
  }): void;
}

/** The part of `tracing` from `cloudflare:workers` this file uses. */
interface ContextTracing {
  /**
   * The invocation's root span.
   *
   * @returns the active span, or `undefined` when there is none
   */
  getActiveSpan(): ContextSpan | undefined;
}

/**
 * Where the invocation's tracing comes from.
 *
 * @public
 */
export interface TracingSource {
  /**
   * The tracing API, or null where there is none. Remembering the outcome is
   * the source's business.
   *
   * @returns the tracing API, or `null` where there is none
   */
  load(): Promise<ContextTracing | null>;
  /**
   * The tracing API if it has loaded already (null for none, undefined for not
   * yet), which lets context be set before a call returns.
   *
   * @returns the tracing API if it has loaded, `null` for none, `undefined` for not yet
   */
  peek(): ContextTracing | null | undefined;
}

/** Longest text kept in one attribute; the rest is cut off. */
const MAX_TEXT = 256;

/**
 * Says what an invocation was doing, for whoever reads its errors.
 *
 * @public
 */
export interface ErrorContext {
  /**
   * Attach attributes to the current invocation so an error in it shows them.
   *
   * @param attributes - the attributes to set
   * @returns a promise that resolves once the attributes are set; it never rejects
   */
  set(attributes: ContextAttributes): Promise<void>;
  /**
   * Record an error on the current invocation's span, grouped by `name`.
   *
   * @param name - the error's name, which Issues groups by
   * @param message - the error's message
   * @returns a promise that resolves once the error is recorded; it never rejects
   */
  recordException(name: string, message: string): Promise<void>;
}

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

/**
 * Sets attributes and records errors on the invocation's root span.
 *
 * @public
 */
export class SpanErrorContext implements ErrorContext {
  /**
   * Make the context.
   *
   * @param tracing - where the span comes from
   */
  public constructor(
    private readonly tracing: TracingSource = new WorkersTracingSource(),
  ) {}

  /**
   * Attach attributes to the current invocation so an error in it shows them.
   * Safe to call anywhere, any number of times (a later call for the same key
   * replaces the earlier value). The first call has to load the runtime
   * module, so where the caller is async it should wait for the result; the
   * returned promise never rejects.
   *
   * @param attributes - the attributes to set
   */
  public async set(attributes: ContextAttributes): Promise<void> {
    try {
      const kept = this.accepted(attributes);
      if (kept.length === 0) {
        return;
      }
      await this.withActiveSpan((span) => {
        // eslint-disable-next-line functional/no-loop-statements -- the loop only sets each attribute on the span
        for (const [key, value] of kept) {
          span.setAttribute(key, value);
        }
      });
    } catch {
      // Never rejects: context is a courtesy to whoever reads the error.
    }
  }

  /**
   * Record an error on the current invocation's span so Issues groups it by
   * `name`. Only the two fixed words are sent, never text that came from a
   * request, a person or a provider.
   *
   * @param name - the error's name, which Issues groups by
   * @param message - the error's message
   * @returns a promise that resolves once the error is recorded; it never rejects
   */
  public async recordException(name: string, message: string): Promise<void> {
    return this.withActiveSpan((span) =>
      span.recordException({
        name: name.slice(0, MAX_TEXT),
        message: message.slice(0, MAX_TEXT),
      }),
    );
  }

  /**
   * Run `apply` on the invocation's root span, if there is one. Once the
   * runtime module has loaded this happens at once, before the call returns, so
   * that context set in a handler that does not wait is still on the span when
   * the invocation ends. Never rejects.
   *
   * @param apply - what to do with the span
   */
  private async withActiveSpan(
    apply: (span: ContextSpan) => void,
  ): Promise<void> {
    const run = (tracing: ContextTracing | null): void => {
      try {
        const span = tracing?.getActiveSpan();
        if (span) {
          apply(span);
        }
      } catch {
        // Context is a convenience: it must never fail a request.
      }
    };
    const ready = this.tracing.peek();
    if (ready !== undefined) {
      run(ready);
      return;
    }
    await this.tracing
      .load()
      .then(run)
      .catch(() => undefined);
  }

  /**
   * The attributes worth keeping: defined, and a string, a finite number or a boolean.
   *
   * @param attributes - the attributes to set
   * @returns the attribute entries worth keeping
   */
  private accepted(attributes: ContextAttributes): [string, ContextValue][] {
    return Object.entries(attributes).flatMap(
      ([key, value]): [string, ContextValue][] => {
        if (typeof value === 'string') {
          return [[key, value.slice(0, MAX_TEXT)]];
        }
        if (
          typeof value === 'boolean' ||
          (typeof value === 'number' && Number.isFinite(value))
        ) {
          return [[key, value]];
        }
        // Anything else (an object, undefined, NaN) is not kept.
        return [];
      },
    );
  }
}

/**
 * The error context the app uses: the invocation's own span.
 *
 * @public
 */
export const errorContext: ErrorContext = new SpanErrorContext();
