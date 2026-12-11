/**
 * @packageDocumentation
 *
 * Reads the JSON body of a request: its media type, its size, that it parses,
 * and that it is an object. Each refusal is the same 4xx problem the REST API
 * has always sent for it.
 */

import { z } from 'zod';

import { bodies } from '@/utils/body';
import { ApiError } from './error';

/** The most bytes a body may have unless a definition says otherwise: 256 KiB. */
export const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/**
 * Read a request's JSON body as an object.
 *
 * @param request - the request
 * @param maxBytes - the most bytes to read
 * @returns the object, with its members as they were sent
 */
export async function jsonObjectOf(
  request: Request,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES,
): Promise<Readonly<Record<string, unknown>>> {
  // Only the media type matters; parameters such as `charset` are ignored.
  const [essence = ''] = (request.headers.get('content-type') ?? '').split(';');
  if (essence.trim().toLowerCase() !== 'application/json') {
    throw ApiError.unsupportedMediaType('application/json');
  }
  const body = await bodies.json(request, maxBytes);
  if (body.kind === 'too-large') {
    throw new ApiError(
      413,
      '/problems/payload-too-large',
      'Payload too large',
      `The request body must be at most ${Math.round(maxBytes / 1024)} KiB.`,
    );
  }
  if (body.kind === 'unparseable') {
    throw ApiError.badRequest('The request body is not valid JSON.');
  }
  const object = JsonObject.safeParse(body.value);
  if (!object.success) {
    throw ApiError.badRequest('The body must be a JSON object.');
  }
  return object.data;
}
