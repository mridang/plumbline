/**
 * @packageDocumentation
 *
 * Refuses a caller over a rate limit, before anything else is looked up, so a
 * page that is cached still counts.
 */

import type { Answer, Exchange, Feature, Next } from '../site';
import type { PageCacheControl } from '../cache/control';
import type { SecurityMiddleware } from '../middleware';
import type { RequestLimiter, ShellContext } from '../shell/parts';

/** Answers an over-limit caller with the refusal and the site's headers. */
export class RefuseOverLimit<Env, Ctx extends ShellContext> implements Feature<
  Env,
  Ctx
> {
  /**
   * Make the feature.
   *
   * @param limiter - what is over its limit
   * @param security - the policy and headers that the refusal carries
   * @param cacheControl - the cache rules the refusal carries
   */
  public constructor(
    private readonly limiter: RequestLimiter<Env>,
    private readonly security: SecurityMiddleware,
    private readonly cacheControl: PageCacheControl,
  ) {}

  /**
   * Refuse the request when the limiter says so, otherwise pass it on.
   *
   * @param exchange - the request and what answers it
   * @param next - the rest of the chain
   * @returns the refusal, or the answer of the rest of the chain
   */
  public async handle(
    exchange: Exchange<Env, Ctx>,
    next: Next<Env, Ctx>,
  ): Promise<Answer> {
    const refused = await this.limiter.refusal(exchange.request, exchange.env);
    if (!refused) {
      return next(exchange);
    }
    return {
      response: this.cacheControl.apply(
        exchange.request,
        this.security.decorate(exchange.request, refused),
      ),
      timing: { edge: 'skip' },
    };
  }
}
