/**
 * `host-meta` (RFC 6415) describes a host's metadata and the templates for
 * resolving resources under it, at `/.well-known/host-meta`. It is served as an
 * XRD XML document, or as a JRD JSON document at `/.well-known/host-meta.json`.
 * The check validates whichever form is served when the file is present and is
 * silent when it is absent.
 *
 * Source: RFC 6415 (https://www.rfc-editor.org/rfc/rfc6415).
 */
import { finding } from '../headers/finding.js';
import type { Finding } from '../headers/finding.js';

/** Parses JSON text into a box, or undefined when the text is not valid JSON. */
function parseJsonText(text: string): { readonly value: unknown } | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return { value };
  } catch {
    return undefined;
  }
}

/** Matches the opening of an `XRD` root element. */
const XRD_ROOT_ELEMENT = /<\s*XRD(\s|>)/iu;

/** The response observed when fetching the host-meta document. */
export interface HostMetaResponse {
  statusCode: number;
  mediaType: string;
  body: string;
}

/** True when the body is a well-formed-looking XRD document. */
function looksLikeXrd(body: string): boolean {
  return XRD_ROOT_ELEMENT.test(body);
}

/** Evaluates a fetch of `/.well-known/host-meta` (or its `.json` form). */
export function hostMetaFindings(response: HostMetaResponse | null): Finding[] {
  if (response === null || response.statusCode === 404) {
    return [];
  }
  if (response.statusCode !== 200) {
    return [];
  }
  const type = response.mediaType.toLowerCase();
  // A JRD (JSON) form must parse as an object; the registered type is
  // application/json but hosts commonly serve the `.json` variant.
  if (type.includes('json')) {
    const json = parseJsonText(response.body);
    if (json === undefined) {
      return [finding('warning', 'The host-meta JRD is not valid JSON.')];
    }
    const parsed = json.value;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return [finding('warning', 'The host-meta JRD must be a JSON object.')];
    }
    return [finding('hint', 'A host-meta JRD document is present.')];
  }
  // Otherwise it must be the XRD XML form.
  if (!looksLikeXrd(response.body)) {
    return [
      finding(
        'warning',
        `The host-meta document must be an XRD document (or a JRD served as JSON), not '${
          response.mediaType
        }'.`,
      ),
    ];
  }
  return [finding('hint', 'A host-meta XRD document is present.')];
}
