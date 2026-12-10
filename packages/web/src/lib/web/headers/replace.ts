/**
 * @packageDocumentation
 *
 * Header helpers that more than one part of the app needs and that belong to
 * none of them.
 */

/**
 * A copy of `headers` with each of `replacements` set, replacing any header of
 * the same name in any letter case. The original is left as it was (a
 * `Response` from the app is read-only anyway), and every cookie is kept.
 *
 * @param headers - the headers
 * @param replacements - the headers to set, which replace any of the same name
 * @returns a new `Headers` with the replacements set
 */
export function replacingHeaders(
  headers: Headers,
  replacements: Readonly<Record<string, string>>,
): Headers {
  const names = new Set(Object.keys(replacements).map((n) => n.toLowerCase()));
  const kept = [...headers].filter(([name]) => !names.has(name));
  return new Headers([...kept, ...Object.entries(replacements)]);
}
