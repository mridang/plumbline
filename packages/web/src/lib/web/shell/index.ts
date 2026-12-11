/**
 * @packageDocumentation
 *
 * The shell of a web app: everything that every response of the app gets, set
 * up once. A request passes through it in this order:
 *
 *  1. it is given a flow id, the caller's own when sane, so it can be followed
 *     through the logs;
 *  2. a caller over a rate limit is refused at once, before anything is looked
 *     up, so a page that is cached still counts;
 *  3. the standard files (`robots.txt`, `sitemap.xml`, the manifest,
 *     `security.txt` and the site's own text documents), `GET /health` and the
 *     policy's violation reports are answered here, so the app has no route
 *     for them; so are the few static files with a rule of their own (icons,
 *     the service worker), fetched from the platform's asset store with their
 *     headers set here;
 *  4. a kept page may come from the edge copy, with a fresh Content Security
 *     Policy nonce of its own;
 *  5. everything else goes to the app, with the policy and its nonce on the
 *     request (that is where Next.js looks for it) and on the response;
 *  6. whatever goes back carries the security and cache headers, and a
 *     `Server-Timing` header with how long the shell took and where.
 *
 * The folder holds the parts of that: `parts.ts` has the types a site and its
 * app are written against, `timing.ts` writes `Server-Timing`, `response.ts`
 * adds a header to a response the app made, and `webshell.ts` is the
 * {@link WebShell} that ties them together.
 *
 * @example
 * ```ts
 * import { WebShell } from '@/lib/web';
 *
 * const shell = WebShell.configure<Env>({
 *   reportPath: '/reports',
 *   policy: {},
 *   headers: {},
 *   edgeCache: {
 *     pages: new Set(['/']),
 *     queryParams: new Set(),
 *     ttlSeconds: 300,
 *     siteName: 'example',
 *   },
 *   cacheControl: {},
 *   files: {
 *     origin: 'https://example.com',
 *     robots: { allow: ['/'], disallow: ['/admin'] },
 *     sitemap: [{ path: '/' }],
 *     manifest: {
 *       name: 'Example',
 *       shortName: 'Example',
 *       description: 'An example site',
 *       themeColor: '#000000',
 *       backgroundColor: '#ffffff',
 *       categories: ['productivity'],
 *     },
 *     security: {
 *       contact: 'mailto:security@example.com',
 *       policy: 'https://example.com/security',
 *     },
 *   },
 *   health: { database: (env) => Boolean(env.DB) },
 * });
 *
 * export default {
 *   fetch: (request: Request, env: Env, ctx: ExecutionContext) =>
 *     shell.handle(request, env, ctx, app),
 * };
 * ```
 */

export { WebShell } from './webshell';
export { serverTiming } from './timing';
export type {
  RequestLimiter,
  ShellApp,
  ShellContext,
  ShellEnv,
  ShellParts,
  WebShellConfig,
} from './parts';
