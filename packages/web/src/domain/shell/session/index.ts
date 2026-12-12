/**
 * @packageDocumentation
 *
 * Who is signed in, as a Server Component or a route sees them: the helpers that
 * read the request's headers from Next.js and hand the session to the auth
 * service. They are a package of their own, apart from `auth`, because they
 * import `next/headers`, which nothing built for the browser may reach.
 */

export { getCurrentUser, getRequestHeaders } from './current-user';
