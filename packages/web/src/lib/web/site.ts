/**
 * @packageDocumentation
 *
 * A site is a chain of features. Each feature looks at a request and either
 * answers it or passes it on. `new Site().use(feature)` adds one to the end of
 * the chain, and `use` returns a new site, so a site is never changed once it
 * is built. The first feature that answers ends the chain, and the answer goes
 * back up through the features that were asked.
 *
 * @example
 * ```ts
 * class Hello implements Feature<Env, Ctx> {
 *   public async handle(exchange: Exchange<Env, Ctx>, next: Next<Env, Ctx>) {
 *     if (new URL(exchange.request.url).pathname === '/hello') {
 *       return { response: new Response('hi'), timing: { edge: 'skip' } };
 *     }
 *     return next(exchange);
 *   }
 * }
 * const site = new Site<Env, Ctx>().use(new Hello());
 * ```
 */

import type { ShellApp, ShellContext } from './shell/parts';

/** What happened to a request on the way to its answer, for the `Server-Timing` header. */
export interface Timing {
  /** What the edge cache did: kept page served, looked and missed, or not consulted. */
  readonly edge: 'hit' | 'miss' | 'skip';
  /** Milliseconds the app took, when it was asked. */
  readonly appMs?: number;
}

/** The answer to a request, and what happened on the way to it. */
export interface Answer {
  /** The response. */
  readonly response: Response;
  /** What happened on the way. */
  readonly timing: Timing;
}

/** One request with what answers it: the Worker's environment, its context and the app behind the shell. */
export interface Exchange<Env, Ctx extends ShellContext> {
  /** The request, with its flow id. */
  readonly request: Request;
  /** The Worker's environment. */
  readonly env: Env;
  /** The Worker's execution context. */
  readonly ctx: Ctx;
  /** The app that answers what the features do not. */
  readonly app: ShellApp<Ctx>;
}

/** The rest of the chain: what answers the request when a feature passes it on. */
export type Next<Env, Ctx extends ShellContext> = (
  exchange: Exchange<Env, Ctx>,
) => Promise<Answer>;

/** One step of a site: it answers the request, or hands it to `next`. */
export interface Feature<Env, Ctx extends ShellContext> {
  /**
   * Answer the request, or pass it on.
   *
   * @param exchange - the request and what answers it
   * @param next - the rest of the chain
   * @returns the answer
   */
  handle(exchange: Exchange<Env, Ctx>, next: Next<Env, Ctx>): Promise<Answer>;
}

/** The answer when no feature answers: the site is built without a terminal feature. */
const unanswered = async (): Promise<Answer> => {
  throw new Error('no feature of the site answered the request');
};

/** A chain of features, in the order they were added. */
export class Site<Env, Ctx extends ShellContext = ShellContext> {
  /** The features, in the order a request meets them. */
  readonly #features: readonly Feature<Env, Ctx>[];

  /**
   * Make a site.
   *
   * @param features - the features, in the order a request meets them
   */
  public constructor(features: readonly Feature<Env, Ctx>[] = []) {
    this.#features = features;
  }

  /**
   * Add a feature at the end of the chain.
   *
   * @param feature - the feature a request meets after the ones already added
   * @returns a new site with the feature added
   */
  public use(feature: Feature<Env, Ctx>): Site<Env, Ctx> {
    return new Site<Env, Ctx>([...this.#features, feature]);
  }

  /**
   * Answer a request by running it through the chain.
   *
   * @param request - the request, with its flow id
   * @param env - the Worker's environment
   * @param ctx - the Worker's execution context
   * @param app - the app that answers what the features do not
   * @returns the answer and what happened on the way
   */
  public async answer(
    request: Request,
    env: Env,
    ctx: Ctx,
    app: ShellApp<Ctx>,
  ): Promise<Answer> {
    const chain = this.#features.reduceRight<Next<Env, Ctx>>(
      (next, feature) => async (exchange) => feature.handle(exchange, next),
      unanswered,
    );
    return chain({ request, env, ctx, app });
  }
}
