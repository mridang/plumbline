/**
 * @packageDocumentation
 *
 * Talking to the scanner container from the server side: starting a scan,
 * reading the stream of lines it answers with, and running the jobs the scan
 * queue hands out in a scanner Durable Object of their own.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

import { ScanFailedError, SiteUnreachableError } from './errors';
import { JOBS_PATH, OutcomeModel } from './scanner';
import type { ScanJob } from './model';
import type { ScannerNamespace } from './scanner-client';
import type { ScanOutcome, ScanResult } from './scanner';

/** A plain JSON object. */
const JsonObject = z.record(z.string(), z.unknown());

/** The stream line that says the page is ready, with where it ended up. */
class ReadyLineModel extends Model({
  type: z.literal('ready'),
  finalUrl: z.string(),
  status: z.number(),
}) {}

/** The stream line that carries one check's outcome. */
class DoneLineModel extends Model({
  type: z.literal('done'),
  outcome: OutcomeModel.schema,
}) {}

/** The stream line that says the page could not be fetched. */
class UnreachableLineModel extends Model({
  type: z.literal('unreachable'),
  detail: z.string(),
}) {}

/** The stream line that ends the scan. */
class EndLineModel extends Model({ type: z.literal('end') }) {}

/** The lines of the scanner's stream the suite reads; others are ignored. */
const LineSchema = z.discriminatedUnion('type', [
  ReadyLineModel.schema,
  DoneLineModel.schema,
  UnreachableLineModel.schema,
  EndLineModel.schema,
]);

/** What has been read of a scan's stream so far. */
interface Progress {
  readonly ready?: { readonly finalUrl: string; readonly status: number };
  readonly ended: boolean;
  readonly outcomes: readonly ScanOutcome[];
  readonly raw: readonly unknown[];
}

/** Scans sites through the scanner container and hands jobs to its Durable Objects. */
export class ScannerService {
  /**
   * Reads the scanner's stream to its end. Throws {@link ScanFailedError} when the
   * site could not be reached, when a line is not JSON, or when the stream stops
   * before its last line (the scanner went away part-way, so what was read is
   * not the whole scan).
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

  /** The scan of `url` as the container's stream; throws {@link ScanFailedError} when it did not start. */
  private async startScan(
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

  /** A scan of `url` through the container; `send` delivers the request to it. */
  public async scanWith(
    send: (request: Request) => Promise<Response>,
    url: string,
  ): Promise<ScanResult> {
    return this.collectScan(await this.startScan(send, url));
  }

  /**
   * What a job is about: jobs with the same key are the same work, so only the
   * newest is run (see `domain/suite/repositories/pending-scans.ts`). A deployment of a live site
   * is the whole repository, a preview is its address, a change of rules is kept
   * apart from deployments so that neither replaces the other.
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
   * it is done. Throws {@link ScanFailedError} when the object could not run it, so
   * the caller can try again.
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
