/** The arguments of a tool call, before they are checked against the schema. */
export type ToolArgs = Readonly<Record<string, unknown>>;

/**
 * The looser spellings of its arguments a tool forgives.
 *
 * A catalogue lists only canonical names, so a model sees one way to say each
 * thing and the input schema can stay closed. A connector that cached an
 * earlier catalogue, or a model carrying an argument over from a similar tool,
 * is corrected rather than refused.
 */
export interface ArgumentSpellings {
  /** Looser names, and the canonical name each one stands for. */
  readonly aliases?: Readonly<Record<string, string>>;
  /**
   * Arguments declared as a list of text that a model may send as one piece of
   * text. Such a value is wrapped into a one-item list before it is checked.
   */
  readonly listsOfText?: readonly string[];
}
