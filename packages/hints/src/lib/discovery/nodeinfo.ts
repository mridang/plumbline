/**
 * NodeInfo exposes metadata about a Fediverse server (software, version, usage)
 * through a discovery document at `/.well-known/nodeinfo`. That document is a
 * JSON object with a `links` array, each entry naming a NodeInfo schema `rel`
 * and the `href` where that schema's document lives. The check validates the
 * links document when present and is silent when it is absent.
 *
 * Source: the NodeInfo protocol (https://nodeinfo.diaspora.software/protocol.html).
 */
import { finding } from '../headers/finding.js';
import { isObject } from '../wellknown/json.js';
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

/** The response observed when fetching the discovery document. */
export interface NodeinfoResponse {
  statusCode: number;
  body: string;
}

/** True for a links entry that names both a schema rel and a target href. */
function isLink(value: unknown): boolean {
  return (
    isObject(value) &&
    typeof value.rel === 'string' &&
    typeof value.href === 'string'
  );
}

/** Evaluates a fetch of `/.well-known/nodeinfo`. */
export function nodeinfoFindings(response: NodeinfoResponse | null): Finding[] {
  if (response === null || response.statusCode === 404) {
    return [];
  }
  if (response.statusCode !== 200) {
    return [];
  }
  const json = parseJsonText(response.body);
  if (json === undefined) {
    return [
      finding(
        'warning',
        'The /.well-known/nodeinfo document is not valid JSON.',
      ),
    ];
  }
  const parsed = json.value;
  const links =
    typeof parsed === 'object' && parsed !== null && 'links' in parsed
      ? parsed.links
      : undefined;
  if (!Array.isArray(links) || links.length === 0) {
    return [
      finding(
        'warning',
        "The /.well-known/nodeinfo document must carry a non-empty 'links' array.",
      ),
    ];
  }
  if (!links.every((link) => isLink(link))) {
    return [
      finding(
        'warning',
        "Every /.well-known/nodeinfo link must have a 'rel' and an 'href'.",
      ),
    ];
  }
  return [
    finding('hint', 'A Fediverse NodeInfo discovery document is present.'),
  ];
}
