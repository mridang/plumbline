import type { JsonContent } from '../tool/results';
import type { FailureExplainer } from '../failures';
import type { ToolRegistry } from '../registry/registry';

/** Where a backend failure is written down before it is explained away. */
export interface FailureLog {
  /**
   * Record that a service a tool depends on failed.
   * @param service - What failed, in the words the assistant is given.
   * @param cause - What actually failed, which may hold details that must not
   *   travel on to an assistant.
   */
  record(service: string, cause: unknown): void;
}

/** What {@link ToolInvoker} needs to run a call. */
export interface ToolInvokerOptions<
  TName extends string,
  TContext,
  TContent = JsonContent,
> {
  /** The tools the server offers. */
  readonly registry: ToolRegistry<TName, TContext, TContent>;
  /** Which failures this app explains to an assistant, and how. */
  readonly failures: FailureExplainer;
  /** Where a backend failure is recorded before it is explained away. */
  readonly log: FailureLog;
}
