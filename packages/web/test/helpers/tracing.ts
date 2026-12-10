import { spans } from './stubs/cloudflare-workers';

/** What a fake span was told. */
export interface FakeTracing {
  /** The attributes set on the active span. */
  readonly attributes: Record<string, unknown>;
  /** The exceptions recorded on the active span. */
  readonly exceptions: readonly { name: string; message: string }[];
  /** Whether there is an active span (there is none outside a request). */
  readonly active: boolean;
  /** Whether the fake span throws from every call. */
  readonly throwing: boolean;
  /** Forget everything the span was told, and make it active and healthy again. */
  readonly reset: () => void;
  /** Say whether there is an active span. */
  readonly setActive: (active: boolean) => void;
  /** Make the fake span throw from every call, or stop doing so. */
  readonly setThrowing: (throwing: boolean) => void;
}

/**
 * What the active span of `cloudflare:workers` (the stub Jest resolves it to,
 * `stubs/cloudflare-workers.ts`) has been told. The returned object shows what
 * the code under test put on it, and a test can make the span absent or failing.
 */
export function installFakeTracing(): FakeTracing {
  const reset = (): void => {
    Object.assign(spans, {
      attributes: {},
      exceptions: [],
      active: true,
      throwing: false,
    });
  };
  reset();
  return {
    get attributes() {
      return spans.attributes;
    },
    get exceptions() {
      return spans.exceptions;
    },
    get active() {
      return spans.active;
    },
    get throwing() {
      return spans.throwing;
    },
    reset,
    setActive: (active) => {
      Object.assign(spans, { active });
    },
    setThrowing: (throwing) => {
      Object.assign(spans, { throwing });
    },
  };
}
