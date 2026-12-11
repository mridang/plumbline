/**
 * @packageDocumentation
 *
 * The message a push carries. A {@link PushPayload} is what your app sends: a
 * title, a body and optional fields the browser's service worker reads to show
 * the notification. It is turned into JSON and encrypted, so keep it small.
 *
 * ```ts
 * import type { PushPayload } from '@/lib/push/messages';
 *
 * const payload: PushPayload = {
 *   title: 'Build finished',
 *   body: 'All checks passed',
 *   url: '/builds/42',
 * };
 * ```
 */

export type { PushPayload } from './payload';
