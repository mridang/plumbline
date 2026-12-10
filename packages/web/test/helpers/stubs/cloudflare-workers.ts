/**
 * The `cloudflare:workers` runtime module for tests, which only exists inside
 * the Workers runtime. Jest resolves the specifier to this file (see
 * `moduleNameMapper` in `jest.config.mjs`), so the code under test imports it
 * as it would in a Worker. It does what the runtime's exports do for the code
 * that uses them: a Durable Object keeps its state and settings, and tracing
 * hands out the active span, which a test can see through {@link spans}.
 */

/** What the active span was told. */
export interface SpanRecord {
  /** The attributes set on the span. */
  attributes: Record<string, unknown>;
  /** The exceptions recorded on the span. */
  exceptions: { name: string; message: string }[];
  /** Whether there is an active span (there is none outside a request). */
  active: boolean;
  /** Whether every call on the span throws. */
  throwing: boolean;
}

/** The span's record, which a test reads and resets. */
export const spans: SpanRecord = {
  attributes: {},
  exceptions: [],
  active: false,
  throwing: false,
};

/** The Durable Object base class: it keeps what the runtime hands it. */
export class DurableObject<Env = unknown> {
  constructor(
    protected ctx: DurableObjectState,
    protected env: Env,
  ) {}
}

/** The active span, while there is one. */
const span = {
  setAttribute(key: string, value: unknown): void {
    if (spans.throwing) {
      throw new Error('span failed');
    }
    spans.attributes[key] = value;
  },
  recordException(exception: { name: string; message: string }): void {
    if (spans.throwing) {
      throw new Error('span failed');
    }
    spans.exceptions.push(exception);
  },
};

/** The tracing API of the runtime. */
export const tracing = {
  getActiveSpan: () => (spans.active ? span : undefined),
};
