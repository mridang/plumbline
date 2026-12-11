/**
 * What Next's own `redirect` throws, as a matcher: the page under test calls
 * the real `redirect`, and a test says where it sent the person.
 */

import { expect } from '@jest/globals';

/**
 * The error `redirect(to)` throws in a server render.
 *
 * @param to - where the page sent the person
 * @returns a matcher for the thrown error
 */
export function redirectedTo(
  to: string,
): ReturnType<typeof expect.objectContaining> {
  return expect.objectContaining({
    digest: `NEXT_REDIRECT;replace;${to};307;`,
  });
}

/** What Next's own `notFound` throws in a server render, as a matcher. */
export const NOT_FOUND: ReturnType<typeof expect.objectContaining> =
  expect.objectContaining({
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });
