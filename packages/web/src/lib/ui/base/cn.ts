/** One class name, or a falsy value that is skipped. */
type ClassPart = string | false | null | undefined;

/**
 * Join class names, skipping anything falsy: `cn('a', cond && 'b')`.
 *
 * @param parts - the class names, or falsy values that are skipped
 * @returns the remaining class names joined by single spaces
 */
export function cn(...parts: readonly ClassPart[]): string {
  return parts.filter(Boolean).join(' ');
}
