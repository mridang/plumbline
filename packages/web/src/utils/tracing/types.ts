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
export interface ContextSpan {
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
export interface ContextTracing {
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
