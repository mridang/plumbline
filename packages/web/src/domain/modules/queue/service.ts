/**
 * @packageDocumentation
 *
 * The scan queue: how the checks of a deployment, of a change of rules and of
 * the scheduled re-check reach the scanner containers.
 *
 * The producers (the GitHub webhook and the cron trigger) put the job in
 * `pending_scans` and send a small message naming its key, then return: nothing
 * waits for a scan. Cloudflare Queues then runs this Worker's consumer for each
 * message, up to the consumer's `max_concurrency` at the same time, and the
 * consumer runs the job in a scanner Durable Object of its own (a name for each
 * job, so a container for each job). The numbers that must agree (the queue's
 * concurrency and the containers it may start) are set side by side in
 * `wrangler.jsonc`; a test holds them to each other.
 *
 * What makes it hold up:
 * - a newer job for the same key replaces an older one that has not started, so
 *   several deployments in a row cause one scan of the newest commit;
 * - the job lives in D1 until it has finished, not in the message, so a message
 *   that is retried, dead-lettered or lost never takes the job with it;
 * - a failed job is retried with a growing delay, then dead-lettered (logged),
 *   and the scheduled sweep sends any job that waits for too long again.
 */

import { sink } from '@/utils/log';

import { PendingScanRepository } from './repository';
import {
  LEASE_MS,
  SCAN_DEAD_LETTER_NAME,
  STALE_MS,
  SWEEP_LIMIT,
  ScanFailedError,
  ScanJobSchema,
} from './model';
import type {
  ConsumerDeps,
  ScanJob,
  ScanMessage,
  ScanQueue,
  ScannerNamespace,
} from './model';
import type { JobScanner } from './ports';
import type { Database } from '@/lib/cloudflare';

/**
 * Leaves jobs for the scanners and runs the ones the queue hands out. It is the
 * one place that knows how a job travels: stored in D1 first, then named by a
 * message, then claimed under a lease by the consumer that runs it.
 */
export class QueueService {
  /** The jobs waiting to be run, kept in D1 until they have finished. */
  public readonly pending: PendingScanRepository;
  readonly #backoff = new RetryBackoff();
  readonly #scanner: JobScanner;

  /**
   * Make the service.
   *
   * @param db - the database the waiting jobs are kept in
   * @param scanner - names the jobs and runs them in a scanner Durable Object
   */
  public constructor(db: Database, scanner: JobScanner) {
    this.pending = new PendingScanRepository(db);
    this.#scanner = scanner;
  }

  /**
   * Leave `job` for the scanners. Resolves once it is stored and, when it needs
   * one, a message is sent; the scan itself runs later. A re-check of a site that
   * is already waiting sends nothing, and a deployment replaces the job already
   * waiting under its key. Returns whether a message was sent.
   *
   * @param queue - the queue binding
   * @param job - the work
   * @param now - the time
   * @returns whether a message was sent
   */
  public async enqueueScan(
    queue: ScanQueue | undefined,
    job: Readonly<ScanJob>,
    now: Date = new Date(),
  ): Promise<boolean> {
    if (!queue) {
      throw new ScanFailedError('Scans are not available.');
    }
    const key = this.#scanner.keyOf(job);
    const seq = await this.pending.putPending(
      key,
      JSON.stringify(job),
      now.toISOString(),
      {
        force: job.kind === 'deployment',
        staleBefore: new Date(now.getTime() - STALE_MS).toISOString(),
      },
    );
    if (seq === null) {
      return false;
    }
    await queue.send({ key, seq });
    return true;
  }

  /**
   * Send the jobs that have waited too long again, whatever became of their
   * messages. Run by the cron trigger, so no job is ever lost for good.
   *
   * @param queue - the queue binding
   * @param now - the time
   * @returns how many jobs were sent again
   */
  public async sweepPending(
    queue: ScanQueue,
    now: Date = new Date(),
  ): Promise<number> {
    const revived = await this.pending.revivePending(
      new Date(now.getTime() - STALE_MS).toISOString(),
      now.toISOString(),
      SWEEP_LIMIT,
    );
    await revived.reduce(async (previous, { key, seq }) => {
      await previous;
      sink.error('scan job waited too long, sent again', key);
      await queue.send({ key, seq });
    }, Promise.resolve());
    return revived.length;
  }

  /**
   * Run the jobs of a batch (the queue is set to batches of one, so each job has
   * the consumer invocation and its 15 minutes to itself). A job that fails is
   * released and retried later; one that cannot be read is dropped, because no
   * retry would ever read it.
   *
   * @param batch - the messages
   * @param deps - what runs a job
   */
  public async consumeScans(
    batch: Pick<MessageBatch<ScanMessage>, 'messages'>,
    deps: ConsumerDeps,
  ): Promise<void> {
    const now = deps.now ?? (() => new Date());
    await batch.messages.reduce(async (previous, message) => {
      await previous;
      await this.#consumeScan(message, deps, now);
    }, Promise.resolve());
  }

  /**
   * Run the job of one message, then ack, retry or drop the message.
   *
   * @param message - the queue message naming the job
   * @param deps - what runs a job
   * @param now - the clock
   */
  async #consumeScan(
    message: MessageBatch<ScanMessage>['messages'][number],
    deps: ConsumerDeps,
    now: () => Date,
  ): Promise<void> {
    const { key } = message.body;
    const at = now();
    const claimed = await this.pending.claimPending(
      key,
      at.toISOString(),
      new Date(at.getTime() - LEASE_MS).toISOString(),
    );
    if (claimed.state === 'gone') {
      message.ack();
      return;
    }
    if (claimed.state === 'busy') {
      message.retry({
        delaySeconds: this.#backoff.backoffSeconds(message.attempts),
      });
      return;
    }
    const { seq, job: text } = claimed.claim;
    const job = ((): ScanJob | undefined => {
      try {
        const parsed = ScanJobSchema.safeParse(JSON.parse(text));
        if (!parsed.success) {
          sink.error('scan job unreadable, dropped', key, parsed.error);
          return undefined;
        }
        return parsed.data;
      } catch (error) {
        sink.error('scan job unreadable, dropped', key, error);
        return undefined;
      }
    })();
    if (job === undefined) {
      await this.pending.finishPending(key, seq);
      message.ack();
      return;
    }
    try {
      await deps.run(`${key}#${seq}`, job);
      await this.pending.finishPending(key, seq);
      message.ack();
    } catch (error) {
      sink.error('scan job failed', {
        key,
        attempt: message.attempts,
        error,
      });
      await this.pending
        .releasePending(key, seq)
        .catch((failure: unknown) =>
          sink.error('scan job lease not released', key, failure),
        );
      message.retry({
        delaySeconds: this.#backoff.backoffSeconds(message.attempts),
      });
    }
  }

  /**
   * The messages that ran out of retries. Each is logged so it can be found in
   * the Worker's logs; its job stays in D1, so the sweep sends it again later (a
   * job that fails for good is therefore tried again each hour, loudly, until
   * its cause is fixed).
   *
   * @param batch - the dead-lettered messages
   */
  public logDeadLetters(
    batch: Pick<MessageBatch<ScanMessage>, 'messages'>,
  ): void {
    batch.messages.map((message) => {
      sink.error('scan job dead-lettered', message.body, {
        attempts: message.attempts,
      });
      message.ack();
      return message.body.key;
    });
  }

  /**
   * The Worker's `queue` handler: the scans and the dead-letter queue.
   *
   * @param batch - the messages
   * @param namespace - the scanner Durable Object namespace
   */
  public async handle(
    batch: MessageBatch<ScanMessage>,
    namespace: ScannerNamespace | undefined,
  ): Promise<void> {
    if (batch.queue === SCAN_DEAD_LETTER_NAME) {
      this.logDeadLetters(batch);
      return;
    }
    await this.consumeScans(batch, {
      run: async (name, job) =>
        this.#scanner.runJobThrough(namespace, name, job),
    });
  }
}

/** Works out how long a failed scan job waits before it is tried again. */
export class RetryBackoff {
  /**
   * How long a message waits before its next try.
   *
   * @param attempts - how many times the message has been delivered
   * @returns seconds: 30, 60, 120 and so on, up to ten minutes
   */
  public backoffSeconds(attempts: number): number {
    return Math.min(600, 30 * 2 ** Math.max(0, attempts - 1));
  }
}
