/**
 * @packageDocumentation
 *
 * The one thing a site wires in to get its browser protections: a
 * {@link SecurityMiddleware} makes a nonce and a Content Security Policy for
 * every request, hands both to the app on the request (where Next.js looks for
 * them), and adds the security headers to whatever the app answers. Everything
 * else in this library is a piece it is built from, and each piece can be used
 * on its own.
 */

import { replacingHeaders } from './headers/replace';
import { NonceRefresher } from './nonce/refresher';
import type { ContentSecurityPolicy } from './policy/csp';
import type { SecurityHeaders } from './headers/headers';
import type { NonceSource } from './nonce/source';

/**
 * What one request is protected with.
 *
 * @public
 */
export interface SecurityContext {
  /** This request's nonce. */
  readonly nonce: string;
  /** This request's Content Security Policy, carrying the nonce. */
  readonly policy: string;
  /** The request to hand to the app: the caller's own, with our policy and nonce on it. */
  readonly forwarded: Request;
}

/**
 * What a {@link SecurityMiddleware} is built from.
 *
 * @public
 */
export interface SecurityMiddlewareOptions {
  /** How the policy for a page is written. */
  readonly policy: ContentSecurityPolicy;
  /** The headers added to every response. */
  readonly headers: SecurityHeaders;
  /** Where nonces come from. */
  readonly nonces: NonceSource;
  /** Gives stored pages a nonce of their own; a plain one by default. */
  readonly refresher?: NonceRefresher;
}

/**
 * Protects each request and response of a site.
 *
 * @public
 */
export class SecurityMiddleware {
  /** Gives stored pages a nonce of their own. */
  private readonly refresher: NonceRefresher;

  /**
   * Make the middleware.
   *
   * @param options - the pieces the protection is made of
   */
  public constructor(private readonly options: SecurityMiddlewareOptions) {
    this.refresher = options.refresher ?? new NonceRefresher();
  }

  /**
   * Start protecting `request`: make its nonce and policy, and the request to
   * forward. The caller's own policy and nonce headers are replaced, not added
   * to, or Next.js could read the caller's nonce instead of ours and render a
   * page (that may then be cached) whose scripts our policy refuses.
   *
   * @param request - the incoming request
   * @returns this request's nonce, policy and the request to forward
   */
  public begin(request: Request): SecurityContext {
    const nonce = this.options.nonces.generate();
    const policy = this.options.policy.buildFor(
      nonce,
      new URL(request.url).pathname,
    );
    const forwarded = new Request(request, {
      headers: replacingHeaders(request.headers, {
        'content-security-policy': policy,
        'x-nonce': nonce,
      }),
    });
    return { nonce, policy, forwarded };
  }

  /**
   * The response with this request's policy on it, when it is an HTML page that
   * carries none of its own. This is the form of a page worth storing: a stored
   * copy must carry its policy, because that is where {@link NonceRefresher}
   * finds the nonce to replace.
   *
   * @param context - this request's protection
   * @param response - the app's response
   * @returns the response, carrying this request's policy where it needs one
   */
  public withPolicy(context: SecurityContext, response: Response): Response {
    const isHtml = (response.headers.get('content-type') ?? '').startsWith(
      'text/html',
    );
    return isHtml && !response.headers.has('content-security-policy')
      ? new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: replacingHeaders(response.headers, {
            'Content-Security-Policy': context.policy,
          }),
        })
      : response;
  }

  /**
   * Finish protecting a response the app made: an HTML page that carries no
   * policy of its own gets this request's, and the security headers are added.
   *
   * @param request - the incoming request
   * @param context - this request's protection
   * @param response - the app's response
   * @returns the protected response
   */
  public finish(
    request: Request,
    context: SecurityContext,
    response: Response,
  ): Response {
    return this.options.headers.apply(
      request,
      this.withPolicy(context, response),
    );
  }

  /**
   * Protect a page that was stored earlier: it gets this request's nonce and
   * policy in place of the ones it was stored with, and the security headers.
   *
   * @param request - the incoming request
   * @param context - this request's protection
   * @param stored - the page kept earlier
   * @returns the stored page, protected for this request
   */
  public async revive(
    request: Request,
    context: SecurityContext,
    stored: Response,
  ): Promise<Response> {
    return this.options.headers.apply(
      request,
      await this.refresher.refresh(stored, context.nonce, context.policy),
    );
  }

  /**
   * The security headers alone, for an answer the app never saw (a refusal).
   *
   * @param request - the incoming request
   * @param response - the answer to protect
   * @returns the response with the security headers
   */
  public decorate(request: Request, response: Response): Response {
    return this.options.headers.apply(request, response);
  }

  /**
   * Protect one request end to end: `next` is the app.
   *
   * @param request - the incoming request
   * @param next - the app, which answers the forwarded request
   * @returns the protected response
   */
  public async handle(
    request: Request,
    next: (forwarded: Request) => Promise<Response> | Response,
  ): Promise<Response> {
    const context = this.begin(request);
    return this.finish(request, context, await next(context.forwarded));
  }
}
