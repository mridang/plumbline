/**
 * @packageDocumentation
 *
 * The last step of a site: a kept page may come from the edge copy, with a
 * fresh Content Security Policy nonce of its own; everything else goes to the
 * app, with the policy and its nonce on the request and the response. This
 * feature always answers, so nothing after it runs.
 */

import type { EdgeCachePolicy } from '../cache/policy';
import type { PageCacheControl } from '../cache/control';
import type { SecurityMiddleware } from '../middleware';
import type { Answer, Exchange, Feature, Next } from '../site';
import type { ShellContext, ShellEnv } from '../shell/parts';

/** The parts that decide the page answer: the policy, the edge copy and the cache rules. */
export interface PageParts {
  /** The policy, headers and nonces of every response. */
  readonly security: SecurityMiddleware;
  /** What the edge may keep a copy of, and under what key. */
  readonly edgeCache: EdgeCachePolicy;
  /** The cache rules of every response. */
  readonly cacheControl: PageCacheControl;
  /** The edge cache, or undefined where there is none. */
  readonly cache?: Cache;
}

/** Answers a page from the edge copy when there is one, and otherwise from the app. */
export class ServePage<
  Env extends ShellEnv,
  Ctx extends ShellContext,
> implements Feature<Env, Ctx> {
  /**
   * Make the feature.
   *
   * @param parts - what decides the answer
   */
  public constructor(private readonly parts: PageParts) {}

  /**
   * Answer the page, from the edge copy or from the app.
   *
   * @param exchange - the request and what answers it
   * @param _next - unused: the app always answers the page
   * @returns the page
   */
  public async handle(
    exchange: Exchange<Env, Ctx>,
    _next: Next<Env, Ctx>,
  ): Promise<Answer> {
    const { security, edgeCache, cacheControl, cache } = this.parts;
    const { request, env, ctx, app } = exchange;
    // Each page gets its own Content Security Policy, with a one-time number
    // the app puts on its scripts.
    const context = security.begin(request);
    const key =
      cache !== undefined && edgeCache.isCacheable(request)
        ? edgeCache.keyFor(request, env.CF_VERSION_METADATA?.id ?? 'dev')
        : undefined;
    if (cache && key) {
      const hit = await cache.match(key);
      if (hit) {
        return {
          response: cacheControl.apply(
            request,
            await security.revive(request, context, hit),
          ),
          timing: { edge: 'hit' },
        };
      }
    }
    const appStarted = performance.now();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the app declares the environment it wants; the shell only passes the Worker's through
    const fetched = await app.fetch(context.forwarded, env as never, ctx);
    const appMs = performance.now() - appStarted;
    // The copy kept at the edge carries its policy, which is where the nonce
    // to replace on a later hit is found; the headers are added to each answer.
    const withPolicy = security.withPolicy(context, fetched);
    if (cache && key) {
      const copy = edgeCache.storableCopy(withPolicy);
      if (copy) {
        ctx.waitUntil(cache.put(key, copy));
      }
    }
    return {
      response: cacheControl.apply(
        request,
        security.decorate(request, withPolicy),
      ),
      timing: { edge: cache && key ? 'miss' : 'skip', appMs },
    };
  }
}
