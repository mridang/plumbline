import type { ContentSecurityPolicy } from '../policy/csp';
import type { SecurityHeaders } from '../headers/headers';
import type { NonceSource } from '../nonce';
import type { NonceRefresher } from '../nonce';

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
