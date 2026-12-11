/**
 * @packageDocumentation
 *
 * Reading the reports browsers send about a site. Two formats arrive at the
 * same address: the Reporting API's (`application/reports+json`, a list of
 * `{ type, url, body }`) and the older CSP one (`application/csp-report`, one
 * `{ "csp-report": {…} }`). Both are boiled down to the same few facts, kept
 * short, with query strings and fragments cut off (an address on the site can
 * carry a sign-in code or a search) and anything from a browser extension left
 * out, because extensions inject scripts and styles into pages and every one of
 * them would otherwise be reported as a fault in the site.
 *
 * Reports come from anyone's browser, or from anyone pretending to be one, so
 * nothing in them is trusted: every field is cut to a short length and made
 * printable before it is logged. The helpers that do the cutting are in
 * `text.ts` and `fields.ts`.
 */

import { ReportFields } from './fields';
import { reportPairs, describeBlocked } from './read';
import { ReportText } from './text';
import type { ReportSummary } from './summary';

export type { ReportSummary } from './summary';

/** The schemes extensions use for their own addresses. */
const EXTENSION_SCHEME =
  /^(?:chrome|moz|safari|safari-web|ms-browser|edge)-extension:/iu;

/**
 * The most reports taken from one request, unless another limit is given.
 *
 * @public
 */
export const MAX_REPORTS_PER_REQUEST = 20;

/**
 * Turns what browsers send into short, printable summaries.
 *
 * @public
 */
export class CspReportParser {
  /** Cuts and cleans the text of a report. */
  private readonly text = new ReportText();

  /** Reads the named fields of a report. */
  private readonly fields = new ReportFields();

  /**
   * Make a parser.
   *
   * @param limit - the most reports taken from one request
   */
  public constructor(
    private readonly limit: number = MAX_REPORTS_PER_REQUEST,
  ) {}

  /**
   * The reports in a request body, whichever format it came in, as summaries,
   * leaving out anything an extension caused and keeping at most the limit.
   * Anything that is not a report is ignored.
   *
   * @param body - the request body, parsed as JSON
   * @returns a summary of each report
   */
  public parse(body: unknown): readonly ReportSummary[] {
    const { text, fields, limit } = this;
    const pairs = reportPairs(body, text, fields);
    return pairs.slice(0, limit).flatMap(([type, report]) => {
      // A report caused by a browser extension says nothing about the site.
      const addresses = [
        fields.field(report, 'blockedURL', 'blocked-uri'),
        fields.field(report, 'sourceFile', 'source-file'),
      ];
      if (addresses.some((address) => EXTENSION_SCHEME.test(address))) {
        return [];
      }
      const blocked = fields.field(report, 'blockedURL', 'blocked-uri');
      // What a blocked address says about the block without the address itself:
      // the keywords browsers use (`inline`, `eval`, `self`), or just the origin.
      const blockedText = describeBlocked(blocked, text);
      return [
        {
          type: text.short(type, 40) || 'unknown',
          page: text.pathOf(
            fields.field(report, 'documentURL', 'document-uri'),
          ),
          blocked: blockedText,
          directive: text.short(
            fields.field(
              report,
              'effectiveDirective',
              'effective-directive',
              'violated-directive',
            ),
            60,
          ),
          disposition: text.short(fields.field(report, 'disposition'), 10),
          sample: text.short(
            fields.field(report, 'sample', 'script-sample'),
            80,
          ),
          source: [
            text.pathOf(fields.field(report, 'sourceFile', 'source-file')),
            fields.field(report, 'lineNumber', 'line-number') ||
              (typeof report['lineNumber'] === 'number'
                ? String(report['lineNumber'])
                : ''),
          ]
            .filter(Boolean)
            .join(':'),
        },
      ];
    });
  }
}
