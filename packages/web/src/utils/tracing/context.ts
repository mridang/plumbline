import { WorkersTracingSource } from './source';
import type {
  ContextAttributes,
  ContextSpan,
  ContextTracing,
  ContextValue,
  ErrorContext,
  TracingSource,
} from './types';

/** Longest text kept in one attribute; the rest is cut off. */
const MAX_TEXT = 256;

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
      const kept = accepted(attributes);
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
  async withActiveSpan(apply: (span: ContextSpan) => void): Promise<void> {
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
}

/**
 * The error context the app uses: the invocation's own span.
 *
 * @public
 */
export const errorContext: ErrorContext = new SpanErrorContext();

/**
 * The attributes worth keeping: defined, and a string, a finite number or a boolean.
 *
 * @param attributes - the attributes to set
 * @returns the attribute entries worth keeping
 */
function accepted(attributes: ContextAttributes): [string, ContextValue][] {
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
