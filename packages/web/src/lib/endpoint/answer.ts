/**
 * @packageDocumentation
 *
 * The response for anything an endpoint threw. An {@link ApiError} is its own
 * problem document; anything else is `otherwise`, or a plain 500 problem that
 * says nothing about the cause.
 */

import { ApiError } from './error';
import { problemResponse } from './problem';

/**
 * The response for something an endpoint threw.
 *
 * @param error - what was thrown
 * @param otherwise - another way to answer what is not an {@link ApiError}
 * @returns the response
 */
export function problemFor(
  error: unknown,
  otherwise?: (error: unknown) => Response,
): Response {
  if (error instanceof ApiError) {
    return error.toResponse();
  }
  return (
    otherwise?.(error) ??
    problemResponse({
      type: '/problems/internal',
      title: 'Internal server error',
      status: 500,
      detail: 'Something went wrong.',
      extra: {},
    })
  );
}
