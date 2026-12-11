/**
 * How a model checks its data.
 *
 * @public
 */
export interface ModelOptions {
  /** Refuse a field the definition does not declare, rather than dropping it. Off by default. */
  readonly strict?: boolean;
}
