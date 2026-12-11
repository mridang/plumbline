/**
 * @packageDocumentation
 *
 * What starting a scan from the page takes: reading the address typed into the
 * box, counting scans against the cooldown, signing the id of a scan that may
 * run, and asking the scanner container to run it.
 */

import { ScanCooldownService } from './limits/cooldown';
import { ScanTargetService } from './target';
import { ScanTokenService } from './token';
import { ScannerClient } from './scanner-client';
import type { ScanClaim, ScanResource } from './token';
import type { Target } from './target';
import type { ScannerNamespace } from './scanner-client';
import type { Clock } from '@/utils/clock';
import type { RateDecision, RateLimitStore } from '@/utils/limit';

/** What a scan needs from the Worker. */
export interface ScansDependencies {
  /** The shared counters of the cooldown. */
  readonly store: RateLimitStore;
  /** The secret scan ids are signed with. */
  readonly secret: string | undefined;
  /** The scanner's Durable Object namespace, when the Worker has one. */
  readonly probe: ScannerNamespace | undefined;
  /** Where the time comes from. */
  readonly clock: Clock;
  /** A random number in [0, 1), for sweeping idle counters and picking a scanner shard. */
  readonly random: () => number;
  /** Runs work after the response has been sent. */
  readonly background: (work: Promise<unknown>) => void;
}

/** Everything a page scan goes through before and while it runs. */
export class ScansService {
  readonly #targets = new ScanTargetService();
  readonly #cooldown: ScanCooldownService;
  readonly #tokens: ScanTokenService;
  readonly #scanner: ScannerClient;

  /**
   * Make the service.
   *
   * @param deps - what a scan needs from the Worker
   */
  public constructor(deps: ScansDependencies) {
    this.#cooldown = new ScanCooldownService(
      deps.store,
      deps.clock,
      deps.random,
      deps.background,
    );
    this.#tokens = new ScanTokenService(deps.secret, deps.clock);
    this.#scanner = new ScannerClient(deps.probe, deps.random);
  }

  /**
   * Read an address typed into the box.
   *
   * @param input - what was typed
   * @returns the URL to scan, or why it cannot be
   */
  public read(input: string): Target {
    return this.#targets.read(input);
  }

  /**
   * Put an address in its canonical form, so one page typed two ways is one page.
   *
   * @param input - the address
   * @returns the canonical address
   */
  public canonicalUrl(input: URL): URL {
    return this.#targets.canonicalUrl(input);
  }

  /**
   * Read the body of a request to start a scan.
   *
   * @param body - the posted body
   * @returns the address to scan, or what is wrong with the body
   */
  public parseRequest(
    body: Readonly<Record<string, unknown>>,
  ): ReturnType<ScanTargetService['parseRequest']> {
    return this.#targets.parseRequest(body);
  }

  /**
   * Count a scan of `url` (canonical) and say whether it may go ahead.
   *
   * @param url - the canonical address
   * @returns the decision
   */
  public async claimScan(url: string): Promise<RateDecision> {
    return this.#cooldown.claimScan(url);
  }

  /**
   * The sentence that tells someone to wait before scanning `url` again.
   *
   * @param url - the address
   * @param retryAfterSeconds - how long to wait
   * @returns the sentence
   */
  public cooldownMessage(url: string, retryAfterSeconds: number): string {
    return this.#cooldown.cooldownMessage(url, retryAfterSeconds);
  }

  /**
   * Count a run of the scan `scanId` and say whether it may go ahead.
   *
   * @param scanId - the signed id of the scan
   * @returns the decision
   */
  public async claimRun(scanId: string): Promise<RateDecision> {
    return this.#cooldown.claimRun(scanId);
  }

  /** Whether scans can be signed: the secret is set. */
  public get tokensConfigured(): boolean {
    return this.#tokens.configured;
  }

  /**
   * Sign the id of a scan of `url`.
   *
   * @param url - the canonical address
   * @returns the id and what it claims
   */
  public async issueToken(
    url: string,
  ): Promise<{ readonly id: string; readonly claim: ScanClaim }> {
    return this.#tokens.issue(url);
  }

  /**
   * The API's view of an issued scan.
   *
   * @param issued - the signed id and its claim
   * @returns the scan as sent
   */
  public tokenResource(
    issued: Readonly<{ id: string; claim: ScanClaim }>,
  ): ScanResource {
    return this.#tokens.resource(issued);
  }

  /**
   * What a signed scan id claims.
   *
   * @param id - the id from the path
   * @returns the claim, or null when the id is forged or has expired
   */
  public async readToken(id: string): Promise<ScanClaim | null> {
    return this.#tokens.read(id);
  }

  /** Whether the scanner container can be reached from this Worker. */
  public get scannerAvailable(): boolean {
    return this.#scanner.available;
  }

  /**
   * Run the checks of a scan in the scanner container.
   *
   * @param url - the address to scan
   * @param signal - cancels the run
   * @returns the scanner's stream of results
   */
  public async runScan(url: string, signal?: AbortSignal): Promise<Response> {
    return this.#scanner.run(url, signal);
  }
}
