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
 * printable before it is logged.
 */

/**
 * One report, reduced to what is worth a log line.
 *
 * @public
 */
export interface ReportSummary {
  /** `csp-violation`, `deprecation`, `permissions-policy-violation`, … */
  readonly type: string;
  /** The page it happened on: path only. */
  readonly page: string;
  /** What was blocked: `inline`, `eval`, `trusted-types-sink`, or an origin. */
  readonly blocked: string;
  /** The directive that was violated (`script-src-elem`, `require-trusted-types-for`, …). */
  readonly directive: string;
  /** `enforce` or `report`. */
  readonly disposition: string;
  /** The start of the offending code, if the browser gave it. */
  readonly sample: string;
  /** Where in which file, path only, if the browser said. */
  readonly source: string;
}

/** The body of one report. */
type ReportBody = Readonly<Record<string, unknown>>;

/** The keywords a browser reports for a block, instead of an address. */
const BLOCKED_KEYWORD = /^(?:inline|eval|self|trusted-types-sink|wasm-eval)$/u;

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
    return this.entries(body)
      .slice(0, this.limit)
      .flatMap(([type, report]) =>
        this.fromExtension(report) ? [] : [this.summarise(type, report)],
      );
  }

  /**
   * The `[type, body]` pairs a request body carries, in either format.
   *
   * @param body - the request body, parsed as JSON
   * @returns the type and body of each report
   */
  private entries(body: unknown): readonly (readonly [string, ReportBody])[] {
    if (Array.isArray(body)) {
      return body.flatMap((entry): [string, ReportBody][] =>
        this.isRecord(entry) && this.isRecord(entry['body'])
          ? [[this.short(entry['type'], 40), entry['body']]]
          : [],
      );
    }
    return this.isRecord(body) && this.isRecord(body['csp-report'])
      ? [['csp-violation', body['csp-report']]]
      : [];
  }

  /**
   * A JSON object.
   *
   * @param value - what the browser sent
   * @returns `true` when the value is a JSON object
   */
  private isRecord(value: unknown): value is ReportBody {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * `value` as text cut to `limit` characters, printable only, or '' if it is not text.
   *
   * @param value - what the browser sent
   * @param limit - the longest result
   * @returns printable text of at most `limit` characters
   */
  private short(value: unknown, limit: number): string {
    if (typeof value !== 'string') {
      return '';
    }
    // Control characters (a line break in a log line could pass for another line) become spaces.
    const head = value.slice(0, limit * 2);
    const printable = Array.from(head, (char) => {
      const code = char.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? ' ' : char;
    }).join('');
    return printable.replaceAll(/\s+/gu, ' ').trim().slice(0, limit);
  }

  /**
   * The first of `keys` in `body` that holds text.
   *
   * @param body - a report body
   * @param keys - the names to look for
   * @returns the first text field found, or an empty string
   */
  private field(body: ReportBody, ...keys: readonly string[]): string {
    return (
      keys
        .map((key) => body[key])
        .find((v): v is string => typeof v === 'string') ?? ''
    );
  }

  /**
   * The path of an address, without its origin, query or fragment; '' when it is not one.
   *
   * @param address - an address from a report
   * @returns the path, or an empty string
   */
  private pathOf(address: string): string {
    try {
      return new URL(address).pathname.slice(0, 200);
    } catch {
      return '';
    }
  }

  /**
   * What a blocked address says about the block without the address itself: the
   * keywords browsers use (`inline`, `eval`, `self`), or just the origin.
   *
   * @param address - the blocked address
   * @returns a keyword or an origin
   */
  private blockedOf(address: string): string {
    if (address === '' || BLOCKED_KEYWORD.test(address)) {
      return address;
    }
    try {
      const { origin, protocol } = new URL(address);
      return origin === 'null' ? protocol : origin;
    } catch {
      return this.short(address, 40);
    }
  }

  /**
   * Whether a report was caused by a browser extension (and so says nothing about the site).
   *
   * @param body - one report body
   * @returns `true` when a report was caused by a browser extension (and so says nothing about the site)
   */
  private fromExtension(body: ReportBody): boolean {
    return [
      this.field(body, 'blockedURL', 'blocked-uri'),
      this.field(body, 'sourceFile', 'source-file'),
    ].some((address) => EXTENSION_SCHEME.test(address));
  }

  /**
   * Boil one report body down to a summary.
   *
   * @param type - the kind of report
   * @param body - the report body
   * @returns the summary of the report
   */
  private summarise(type: string, body: ReportBody): ReportSummary {
    return {
      type: this.short(type, 40) || 'unknown',
      page: this.pathOf(this.field(body, 'documentURL', 'document-uri')),
      blocked: this.blockedOf(this.field(body, 'blockedURL', 'blocked-uri')),
      directive: this.short(
        this.field(
          body,
          'effectiveDirective',
          'effective-directive',
          'violated-directive',
        ),
        60,
      ),
      disposition: this.short(this.field(body, 'disposition'), 10),
      sample: this.short(this.field(body, 'sample', 'script-sample'), 80),
      source: [
        this.pathOf(this.field(body, 'sourceFile', 'source-file')),
        this.field(body, 'lineNumber', 'line-number') ||
          (typeof body['lineNumber'] === 'number'
            ? String(body['lineNumber'])
            : ''),
      ]
        .filter(Boolean)
        .join(':'),
    };
  }
}
