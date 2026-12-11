/**
 * @packageDocumentation
 *
 * The one thing a site wires in to get its browser protections: a
 * {@link SecurityMiddleware} makes a nonce and a Content Security Policy for
 * every request, hands both to the app on the request (where Next.js looks for
 * them), and adds the security headers to whatever the app answers. Everything
 * else in this library is a piece it is built from, and each piece can be used
 * on its own.
 *
 * The folder has two files: `options.ts` holds what the middleware is built
 * from and what one request is protected with, and `security.ts` holds the
 * {@link SecurityMiddleware} itself.
 *
 * @example
 * ```ts
 * import { SecurityMiddleware } from '@/lib/web/middleware';
 *
 * const security = new SecurityMiddleware({ policy, headers, nonces });
 * const response = await security.handle(request, (forwarded) => app(forwarded));
 * ```
 */

export { SecurityMiddleware } from './security';
export type { SecurityContext, SecurityMiddlewareOptions } from './options';
