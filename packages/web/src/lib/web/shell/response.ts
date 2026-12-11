import { replacingHeaders } from '../headers/replace';

/**
 * The response with one more header (responses from the app are read-only).
 *
 * @param response - the response
 * @param name - the header's name
 * @param value - the header's value
 * @returns a copy with the header set
 */
export function withHeader(
  response: Response,
  name: string,
  value: string,
): Response {
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: replacingHeaders(response.headers, { [name]: value }),
  });
}
