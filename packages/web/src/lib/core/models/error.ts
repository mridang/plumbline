/**
 * @packageDocumentation
 *
 * The error a model throws when data does not fit its shape. It lists every problem, not only the first, so a caller can show all of them at once.
 */
import type { z } from 'zod';

/**
 * One problem with one field.
 *
 * @public
 */
export interface ModelIssue {
  /** The field's path, such as `host` or `owner.login`. `(root)` when the whole value is wrong. */
  readonly path: string;
  /** What is wrong, in words. */
  readonly message: string;
}

/**
 * Data that does not fit a model. The message names the model and lists each problem on its own line.
 *
 * @public
 */
export class ModelError extends Error {
  /** The name of this error, as logs show it. */
  public override readonly name: string = 'ModelError';

  /** Every problem found, in the order Zod found them. */
  public readonly issues: readonly ModelIssue[];

  /**
   * Make the error for one failed parse.
   *
   * @param model - the name of the model class that rejected the data
   * @param issues - the problems Zod reported
   */
  public constructor(model: string, issues: readonly z.core.$ZodIssue[]) {
    const found = issues.map((issue) => ({
      path: issue.path.map(String).join('.') || '(root)',
      message: issue.message,
    }));
    super(
      [
        `${model} is invalid:`,
        ...found.map((issue) => `  - ${issue.path}: ${issue.message}`),
      ].join('\n'),
    );
    this.issues = found;
  }
}
