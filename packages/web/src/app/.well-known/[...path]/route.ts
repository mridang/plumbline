/**
 * @packageDocumentation
 *
 * Any other `/.well-known/` address: there is nothing here, and the answer says
 * so in a form a client can read.
 */

/** Metadata is public and safe for any page to read. */
const CORS = { 'Access-Control-Allow-Origin': '*' };

export function GET(): Response {
  return Response.json(
    { error: 'not_found', error_description: 'No such well-known resource.' },
    {
      status: 404,
      headers: { ...CORS, 'Cache-Control': 'public, max-age=600' },
    },
  );
}

export const OPTIONS = (): Response =>
  new Response(null, { status: 204, headers: CORS });
