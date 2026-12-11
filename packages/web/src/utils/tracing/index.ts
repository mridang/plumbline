/**
 * @packageDocumentation
 *
 * Application context for Workers Issues. Cloudflare shows the attributes set
 * on the invocation's root span next to an error, so an error can say who and
 * what it affected. Everything here is best effort: where there is no Workers
 * runtime (plain Node, tests) or no active span, it does nothing, and it never
 * throws.
 *
 * Only plain facts go in: an internal user number, the kind of sign-in, a
 * fixed reason code. Never an email address, a name, an address, a cookie, a
 * token, a code or any text from a request or from Google.
 *
 * The folder has three parts. `types` holds the shapes the parts share: the
 * attribute values, the {@link ErrorContext} and {@link TracingSource} contracts,
 * and the slice of the runtime's tracing API this code uses. `source` holds
 * {@link WorkersTracingSource}, which loads `cloudflare:workers` once. `context`
 * holds {@link SpanErrorContext}, which sets attributes and records errors on the
 * root span, and the shared {@link errorContext} instance the app uses.
 *
 * ```ts
 * import { errorContext } from '@/utils/tracing';
 *
 * await errorContext.set({ uid: user.id, provider: 'google' });
 * await errorContext.recordException('SignInError', 'sign-in expired');
 * ```
 */
export type {
  ContextAttributes,
  ContextValue,
  ErrorContext,
  TracingSource,
} from './types';
export { WorkersTracingSource } from './source';
export { SpanErrorContext, errorContext } from './context';
