/**
 * @packageDocumentation
 *
 * The date codec. A model field declared with `isoDate` holds a `Date` in code and an ISO 8601 string in UTC on the wire, such as `2026-12-11T09:30:00.000Z`.
 */
import { z } from 'zod';

/**
 * A `Date` on the inside, an ISO 8601 UTC string on the outside. Parsing turns the string into a `Date` and rejects anything that is not a real instant. Writing turns the `Date` back into the string with `toISOString()`.
 *
 * @public
 */
export const isoDate = z.codec(z.iso.datetime(), z.date(), {
  decode: (text) => new Date(text),
  encode: (date) => date.toISOString(),
});
