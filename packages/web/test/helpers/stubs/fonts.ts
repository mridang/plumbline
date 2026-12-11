/**
 * The page frame's classes without the typefaces, which only the Next compiler
 * can load. It has the exports of `src/app/_fonts.ts`.
 */

/** The classes of `<html>`. */
export const HTML_CLASS = 'fonts-on-html';

/** The classes of `<body>`. */
export const BODY_CLASS = 'classes-on-body';

/** Extra attributes for `<html>`. */
export const HTML_ATTRIBUTES = { 'data-test': 'yes' } satisfies Readonly<
  Record<string, string>
>;
