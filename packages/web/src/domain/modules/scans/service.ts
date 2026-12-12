/**
 * @packageDocumentation
 *
 * Talking to the scanner container from the server side: starting a scan of
 * a page and passing its stream on, reading the stream of lines a scan
 * answers with, and running the jobs the scan queue hands out in a scanner
 * Durable Object of their own.
 */

import { z } from 'zod';
import {
  INTERACTIVE_SHARDS,
  JOBS_PATH,
  LineSchema,
  NDJSON,
  ScanFailedError,
  ScannerError,
  SiteUnreachableError,
} from './model';
import type { Progress, ScanJob, ScanResult } from './model';
import type { ScannerNamespace } from './ports';

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/**
 * Start the scan of an address through the container.
 *
 * @param send - delivers a request to the container
 * @param url - the address to scan
 * @returns the container's stream of lines
 * @throws {ScanFailedError} when the container did not answer
 */
async function startScan(
  send: (request: Request) => Promise<Response>,
  url: string,
): Promise<ReadableStream<Uint8Array>> {
  const answer = await send(
    new Request('https://scanner.internal/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  );
  if (!answer.ok || !answer.body) {
    throw new ScanFailedError('The scanner did not answer.');
  }
  return answer.body;
}

/**
 * Starts scans of a page in the scanner container and hands back their
 * streams. Scans started from the page are spread over a few scanner objects
 * so a busy minute is not one container's queue.
 */
export class ScansService {
  readonly #namespace: ScannerNamespace | undefined;
  readonly #random: () => number;

  /**
   * Make the client.
   *
   * @param namespace - the scanner's Durable Object namespace, when there is one
   * @param random - a random number in [0, 1), for spreading scans over the shards
   */
  public constructor(
    namespace: ScannerNamespace | undefined,
    random: () => number,
  ) {
    this.#namespace = namespace;
    this.#random = random;
  }

  /**
   * Whether there is a scanner to ask.
   *
   * @returns true when the Worker has a scanner namespace
   */
  public get available(): boolean {
    return this.#namespace !== undefined;
  }

  /**
   * The name of the scanner object for the next page scan.
   *
   * @returns a name that spreads scans over the shards
   */
  public interactiveName(): string {
    return `interactive-${Math.floor(this.#random() * INTERACTIVE_SHARDS)}`;
  }

  /**
   * Start the scan of an address in the scanner and return its stream.
   *
   * @param url - the address to scan
   * @param signal - stops the scan when the caller goes away
   * @returns the scanner's stream of lines
   * @throws {ScannerError} when there is no container or it did not start or answer
   */
  public async run(url: string, signal?: AbortSignal): Promise<Response> {
    const namespace = this.#namespace;
    if (!namespace) {
      throw new ScannerError('Scans are not available.');
    }
    const stub = namespace.get(namespace.idFromName(this.interactiveName()));
    const answer = await stub.fetch(
      new Request('https://scanner.internal/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
        ...(signal ? { signal } : {}),
      }),
    );
    if (!answer.ok || !answer.body) {
      throw new ScannerError('The scanner did not answer.');
    }
    return new Response(answer.body, {
      status: 200,
      headers: { 'content-type': NDJSON, 'cache-control': 'no-store' },
    });
  }
}

export class ScannerService {
  /**
   * Reads the scanner's stream to its end. Throws {@link ScanFailedError} when the
   * site could not be reached, when a line is not JSON, or when the stream stops
   * before its last line (the scanner went away part-way, so what was read is
   * not the whole scan).
   *
   * @param body - the scanner's stream
   * @returns what the scan came to
   */
  public async collectScan(
    body: ReadableStream<Uint8Array>,
  ): Promise<ScanResult> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const take = (progress: Progress, line: string): Progress => {
      if (line.trim() === '') {
        return progress;
      }
      const json = (() => {
        try {
          return JSON.parse(line) as unknown;
        } catch {
          throw new ScanFailedError(
            'The scanner sent a line that is not JSON.',
          );
        }
      })();
      const parsed = LineSchema.safeParse(json);
      if (!parsed.success) {
        return progress;
      }
      const event = parsed.data;
      switch (event.type) {
        case 'unreachable': {
          throw new SiteUnreachableError(event.detail);
        }
        case 'ready': {
          return {
            ...progress,
            ready: { finalUrl: event.finalUrl, status: event.status },
          };
        }
        case 'done': {
          return {
            ...progress,
            outcomes: [...progress.outcomes, event.outcome],
            raw: [
              ...progress.raw,
              JsonObject.safeParse(json).data?.['outcome'],
            ],
          };
        }
        default: {
          return { ...progress, ended: true };
        }
      }
    };
    const read = async (
      buffer: string,
      progress: Progress,
    ): Promise<Progress> => {
      const { done, value } = await reader.read();
      const parts = (buffer + decoder.decode(value, { stream: !done })).split(
        '\n',
      );
      const next = parts
        .slice(0, -1)
        .reduce((soFar, line) => take(soFar, line), progress);
      const rest = parts.at(-1) ?? '';
      return done ? take(next, rest) : read(rest, next);
    };
    const { ready, ended, outcomes, raw } = await read('', {
      ended: false,
      outcomes: [],
      raw: [],
    });
    if (!ready || !ended) {
      throw new ScanFailedError('The scan stopped before it finished.');
    }
    return { ...ready, outcomes, raw };
  }

  /**
   * Scan an address through the container.
   *
   * @param send - delivers a request to the container
   * @param url - the address to scan
   * @returns what the scan came to
   */
  public async scanWith(
    send: (request: Request) => Promise<Response>,
    url: string,
  ): Promise<ScanResult> {
    return this.collectScan(await startScan(send, url));
  }

  /**
   * What a job is about: jobs with the same key are the same work, so only the
   * newest is run (see `domain/modules/queue/repository.ts`). A deployment of a live site
   * is the whole repository, a preview is its address, a change of rules is kept
   * apart from deployments so that neither replaces the other.
   *
   * @param job - the job
   * @returns its key
   */
  public keyOf(job: Readonly<ScanJob>): string {
    if (job.kind === 'recheck') {
      return `site:${job.userId}:${job.host}`;
    }
    const { repo, environment, url } = job.deployed;
    if (job.force) {
      return `config:${repo}`;
    }
    return environment === 'production'
      ? `deploy:${repo}`
      : `preview:${repo}:${url ?? ''}`;
  }

  /**
   * Run `job` in the scanner Durable Object called `name` (each name has its own
   * container, so jobs of different names run at the same time) and resolve when
   * it is done.
   *
   * @param namespace - the scanner's namespace, when the Worker has one
   * @param name - the name of the object to run it in
   * @param job - the job
   * @throws {ScanFailedError} when the object could not run it, so the caller can try again
   */
  public async runJobThrough(
    namespace: ScannerNamespace | undefined,
    name: string,
    job: Readonly<ScanJob>,
  ): Promise<void> {
    if (!namespace) {
      throw new ScanFailedError('Scans are not available.');
    }
    const stub = namespace.get(namespace.idFromName(name));
    const answer = await stub.fetch(
      new Request(`https://scanner.internal${JOBS_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(job),
      }),
    );
    if (!answer.ok) {
      const body = await answer.text();
      throw new ScanFailedError(
        `The scanner did not run the job (${answer.status}): ${body.slice(0, 200)}`,
      );
    }
  }
}
