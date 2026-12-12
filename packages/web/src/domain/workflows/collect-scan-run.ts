/**
 * @packageDocumentation
 *
 * Reads a scanner's stream to its end and builds the run it came to: the scans
 * module reads the stream, the reports module turns what it found into a run.
 */

import type { ScannerService } from '@/domain/modules/scans';
import type { SuiteRun, SuiteRunBuilder } from '@/domain/modules/outcomes';

/** What the workflow is made of. */
export interface CollectScanRunDependencies {
  /** Reads a scanner's stream. */
  readonly scanner: Pick<ScannerService, 'collectScan'>;
  /** Builds the run of a scan. */
  readonly runBuilder: Pick<SuiteRunBuilder, 'suiteRunOf'>;
}

/** Collects the run of a scan. */
export class CollectScanRun {
  readonly #d: CollectScanRunDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: CollectScanRunDependencies) {
    this.#d = deps;
  }

  /**
   * Read a scanner's stream to its end and build the run it came to.
   *
   * @param body - the scanner's stream
   * @returns the run
   */
  public async run(body: ReadableStream<Uint8Array>): Promise<SuiteRun> {
    return this.#d.runBuilder.suiteRunOf(
      await this.#d.scanner.collectScan(body),
    );
  }
}
