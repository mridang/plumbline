/**
 * @packageDocumentation
 *
 * Reading the parts of a request body the parser needs: the `[type, body]` pairs
 * in either report format, and what a blocked address says about the block
 * without the address itself.
 */

import type { ReportFields, ReportBody } from './fields';
import type { ReportText } from './text';

/** The keywords a browser reports for a block, instead of an address. */
const BLOCKED_KEYWORD = /^(?:inline|eval|self|trusted-types-sink|wasm-eval)$/u;

/**
 * What a blocked address says about the block without the address itself: the
 * keyword a browser uses (`inline`, `eval`, `self`), or the origin of the address,
 * or its scheme for an opaque one. An address that is not one is cut to forty characters.
 *
 * @param blocked - the blocked address, or keyword, from a report
 * @param text - the text cutter
 * @returns the keyword, the origin, the scheme, or the cut text
 */
export function describeBlocked(blocked: string, text: ReportText): string {
  if (blocked === '' || BLOCKED_KEYWORD.test(blocked)) {
    return blocked;
  }
  if (!URL.canParse(blocked)) {
    return text.short(blocked, 40);
  }
  const { origin, protocol } = new URL(blocked);
  if (origin === 'null') {
    return protocol;
  }
  return origin;
}

/**
 * The `[type, body]` pairs a request body carries, in either format.
 *
 * @param body - the request body, parsed as JSON
 * @param text - the text cutter
 * @param fields - the field reader
 * @returns the type and body of each report
 */
export function reportPairs(
  body: unknown,
  text: ReportText,
  fields: ReportFields,
): readonly (readonly [string, ReportBody])[] {
  if (Array.isArray(body)) {
    return body.flatMap((entry): [string, ReportBody][] =>
      fields.isRecord(entry) && fields.isRecord(entry['body'])
        ? [[text.short(entry['type'], 40), entry['body']]]
        : [],
    );
  }
  if (fields.isRecord(body) && fields.isRecord(body['csp-report'])) {
    return [['csp-violation', body['csp-report']]];
  }
  return [];
}
