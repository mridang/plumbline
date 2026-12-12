/**
 * The JSON Schema of `plumbline.yaml`.
 *
 *   GET /schemas/plumbline.schema.json → 200 the schema, 304 when `If-None-Match` is its ETag.
 *
 * A document for editors, not part of the REST contract, so it lives outside
 * `/api` (the `api-design` skill) and is not in `openapi.json`. The behaviour is
 * in `buildSchema`; this file only serves it, with the headers an editor and a
 * shared cache need: the schema media type, a permissive CORS header (editors
 * and web tools fetch it from other origins), an ETag and a short public cache.
 */

import { ConfigSchema } from '@/domain/modules/config';
import { configCatalogue } from '@/domain/services';
import { SITE_URL } from '@/domain/shell/site';

const configSchema = new ConfigSchema();

/** The `W/` that marks a weak ETag. */
const WEAK_ETAG_PREFIX = /^W\//u;

/** Built once per instance: it only changes with a new build. */
const BODY = `${JSON.stringify(configSchema.buildSchema(configCatalogue, SITE_URL), null, 2)}\n`;

/** The first 16 bytes of the body's SHA-256, as hex, quoted: a strong validator. */
async function etagOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return `"${Buffer.from(digest, 0, 16).toString('hex')}"`;
}

const ETAG = etagOf(BODY);

/** Whether the request's `If-None-Match` lists `etag` (or `*`). */
function matches(header: string | null, etag: string): boolean {
  return (
    header
      ?.split(',')
      .map((part) => part.trim().replace(WEAK_ETAG_PREFIX, ''))
      .some((part) => part === '*' || part === etag) ?? false
  );
}

/** `GET /schemas/plumbline.schema.json`. Needs no sign-in. */
export async function GET(request: Request): Promise<Response> {
  const etag = await ETAG;
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    ETag: etag,
  };
  if (matches(request.headers.get('if-none-match'), etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(BODY, {
    status: 200,
    headers: {
      ...headers,
      // Editors accept `application/json` too; this is the registered type.
      'Content-Type': 'application/schema+json; charset=utf-8',
    },
  });
}
