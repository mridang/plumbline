/**
 * @packageDocumentation
 *
 * Serves the few static files with a rule of their own (icons, the service
 * worker) from the platform's asset store, with their headers set here.
 */

import type { StaticAssets } from '../assets';
import type { Answer, Exchange, Feature, Next } from '../site';
import type { ShellContext } from '../shell/parts';

/** Answers the requests for the static files that have a rule. */
export class ServeAssets<Env, Ctx extends ShellContext> implements Feature<
  Env,
  Ctx
> {
  /**
   * Make the feature.
   *
   * @param assets - the answerer for the static files
   */
  public constructor(private readonly assets: StaticAssets<Env>) {}

  /**
   * Answer a request for a static file, or pass it on.
   *
   * @param exchange - the request and what answers it
   * @param next - the rest of the chain
   * @returns the file, or the answer of the rest of the chain
   */
  public async handle(
    exchange: Exchange<Env, Ctx>,
    next: Next<Env, Ctx>,
  ): Promise<Answer> {
    const served = await this.assets.answer(exchange.request, exchange.env);
    if (!served) {
      return next(exchange);
    }
    return { response: served, timing: { edge: 'skip' } };
  }
}
