/**
 * @packageDocumentation
 *
 * Entity tags for optimistic concurrency and cheap re-reads. A tag is a hash of
 * a resource's content, so it changes exactly when the content does.
 * `If-Match` on a write refuses (412) if the resource changed meanwhile.
 */

import { ApiError } from './error';

/** The weak-validator marker at the start of an entity tag. */
const WEAK_MARKER = /^W\//u;

/**
 * The entity tag of some content.
 *
 * @param text - the content
 * @returns a quoted tag that changes with the content
 */
export async function entityTag(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return `"${Buffer.from(digest, 0, 8).toString('hex')}"`;
}

/**
 * The tags named in an `If-Match` or `If-None-Match` header.
 *
 * @param header - the header's value
 * @returns the tags, without weak markers
 */
function tagsIn(header: string): readonly string[] {
  return header
    .split(',')
    .map((t) => t.trim().replace(WEAK_MARKER, ''))
    .filter(Boolean);
}

/**
 * Whether a write with this `If-Match` header may go ahead: yes with no header,
 * and otherwise when it names the current tag or `*`.
 *
 * @param header - the `If-Match` header, or null
 * @param current - the resource's current tag
 * @returns whether the write may go ahead
 */
export function ifMatchSatisfied(
  header: string | null,
  current: string,
): boolean {
  if (header === null) {
    return true;
  }
  const tags = tagsIn(header);
  return tags.includes('*') || tags.includes(current);
}

/**
 * Whether an `If-None-Match` header says the client already has `current`, so
 * a read may answer 304 instead of the body.
 *
 * @param header - the `If-None-Match` header, or null
 * @param current - the resource's current tag
 * @returns whether the client's copy is current
 */
export function ifNoneMatchHit(
  header: string | null,
  current: string,
): boolean {
  if (header === null) {
    return false;
  }
  const tags = tagsIn(header);
  return tags.includes('*') || tags.includes(current);
}

/**
 * Refuse a write (412) whose `If-Match` does not match the resource as it is
 * now.
 *
 * @param ifMatch - the request's `If-Match` header, or null
 * @param current - the resource as it would be sent, as JSON text
 * @throws {ApiError} a 412 when the caller's copy is stale
 */
export async function checkPrecondition(
  ifMatch: string | null,
  current: string,
): Promise<void> {
  if (!ifMatchSatisfied(ifMatch, await entityTag(current))) {
    throw ApiError.preconditionFailed();
  }
}
