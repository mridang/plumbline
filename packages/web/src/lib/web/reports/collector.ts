/**
 * @packageDocumentation
 *
 * Where browsers report what the Content Security Policy blocked. Without this
 * a policy that breaks something for a real visitor is invisible: the page just
 * does not work, and nobody is told. Each report becomes one structured log
 * line, which the Worker's observability keeps.
 */

import { decodeChunks, readChunks } from '@/utils/body';
import { sink } from '@/utils/log';
import { CspReportParser } from './parser';

/** The largest report body read: a few reports are a few hundred bytes each. */
export const MAX_REPORT_BYTES = 16_384;

/** A report body that parsed as JSON. */
interface Parsed {
  /** What it parsed to. */
  readonly value: unknown;
}

/**
 * Takes in the reports browsers send to one address (`application/reports+json`
 * or `application/csp-report`). Answers 204 whether or not anything was worth
 * logging (a browser cannot do anything with an answer), 400 for a body that is
 * not JSON, and 413 for one over 16 KiB. Needs no sign-in: browsers send these
 * anonymously, and the edge limits how many one address may send.
 *
 * @public
 */
export class ReportCollector {
  /** Turns the reports browsers send into log lines. */
  private readonly parser = new CspReportParser();

  /**
   * Make a collector.
   *
   * @param path - where browsers send their reports
   */
  public constructor(private readonly path: string) {}

  /**
   * The answer to a report, if the request is one.
   *
   * @param request - the incoming request
   * @returns the answer, or `undefined` when the request is for something else
   */
  public async answer(request: Request): Promise<Response | undefined> {
    if (
      request.method !== 'POST' ||
      new URL(request.url).pathname !== this.path
    ) {
      return undefined;
    }
    const { chunks, truncated } = await readChunks(
      request.body,
      MAX_REPORT_BYTES,
    );
    if (truncated) {
      return new Response(null, { status: 413 });
    }
    const body = ((): Parsed | undefined => {
      try {
        return { value: JSON.parse(decodeChunks(chunks)) };
      } catch {
        return undefined;
      }
    })();
    if (!body) {
      return new Response(null, { status: 400 });
    }
    // eslint-disable-next-line functional/no-loop-statements -- the loop only logs each report
    for (const report of this.parser.parse(body.value)) {
      sink.log('[csp-report]', JSON.stringify(report));
    }
    return new Response(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
