/**
 * @packageDocumentation
 *
 * The platform interfaces: what the app needs from the place it runs, written
 * without any platform's own types. The rest of the code depends on these
 * interfaces only. `lib/cloudflare` implements them for Cloudflare Workers, and
 * the composition root is the one place that connects a platform to the code.
 *
 * ## The interfaces
 *
 * - `Origin` works out the public origin a request was made to.
 * - `Background` runs work after the response has been sent.
 * - `CacheProvider` gives the platform's response cache, if there is one.
 * - `Database` gives the client the app queries.
 * - `Assets` serves the static files the app ships with.
 * - `Limiter` decides whether a request under a key may go ahead.
 * - `Queue` holds work that must not be lost until a consumer takes it.
 * - `Channel` fans a message out to the listeners connected right now.
 *
 * ## Example
 *
 * A function that needs to run work after a response depends on `Background`,
 * not on Cloudflare, so it can be tested with a small real implementation.
 *
 * ```ts
 * import type { Background } from '@/lib/core';
 *
 * class Recorder implements Background {
 *   public readonly work: Promise<unknown>[] = [];
 *
 *   public runInBackground(work: Promise<unknown>): void {
 *     this.work.push(work);
 *   }
 * }
 * ```
 */

export type { Assets } from './assets';
export type { Background } from './background';
export type { CacheProvider } from './cache';
export type { Channel } from './channel';
export type { Database } from './database';
export type { Limiter } from './limiter';
export type { Origin } from './origin';
export type { Queue } from './queue';
