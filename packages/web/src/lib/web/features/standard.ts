/**
 * @packageDocumentation
 *
 * Answers the standard files (`robots.txt`, `sitemap.xml`, the manifest,
 * `security.txt`), `GET /health` and the policy's violation reports, so the app
 * has no route for them.
 */

import type { HealthEndpoint } from '../health';
import type { SiteFiles } from '../files/site';
import type { ReportCollector } from '../reports/collector';
import type { SecurityMiddleware } from '../middleware';
import type { Answer, Exchange, Feature, Next } from '../site';
import type { ShellContext } from '../shell';

/** The parts that answer the standard files, the health check and the reports. */
export interface StandardAnswers<Env> {
  /** The standard files the site answers itself. */
  readonly files?: SiteFiles;
  /** Answers `GET /health`. */
  readonly health?: HealthEndpoint<Env>;
  /** Takes in the reports browsers send about what the policy blocked. */
  readonly reports?: ReportCollector;
  /** The policy and headers every answer carries. */
  readonly security: SecurityMiddleware;
}

/** Answers the standard files, the health check and the reports. */
export class ServeStandard<Env, Ctx extends ShellContext> implements Feature<
  Env,
  Ctx
> {
  /**
   * Make the feature.
   *
   * @param answers - what answers the requests this feature covers
   */
  public constructor(private readonly answers: StandardAnswers<Env>) {}

  /**
   * Answer a standard request, or pass it on.
   *
   * @param exchange - the request and what answers it
   * @param next - the rest of the chain
   * @returns the answer, or the answer of the rest of the chain
   */
  public async handle(
    exchange: Exchange<Env, Ctx>,
    next: Next<Env, Ctx>,
  ): Promise<Answer> {
    const { files, health, reports, security } = this.answers;
    const file =
      files?.answer(exchange.request) ??
      (await health?.answer(exchange.request, exchange.env)) ??
      (await reports?.answer(exchange.request));
    if (!file) {
      return next(exchange);
    }
    return {
      response: security.decorate(exchange.request, file),
      timing: { edge: 'skip' },
    };
  }
}
