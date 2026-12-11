/**
 * @packageDocumentation
 *
 * The static files a Worker ships, served by the Workers Assets binding behind
 * the core {@link Assets} interface.
 */

import type { Assets } from '@/lib/core';

/**
 * The part of the Workers Assets binding the app uses.
 *
 * @public
 */
export interface AssetsBinding {
  /**
   * Fetch a static file.
   *
   * @param request - the request for the file
   * @returns the response carrying the file, or a not-found response
   */
  fetch(request: Request): Promise<Response>;
}

/**
 * Serves static files from the Workers Assets binding.
 *
 * @public
 */
export class CloudflareAssets implements Assets<Request, Response> {
  /**
   * Make the assets over a binding.
   *
   * @param binding - the Workers Assets binding
   */
  public constructor(private readonly binding: AssetsBinding) {}

  /**
   * Fetch the static file a request asks for.
   *
   * @param request - the request for the file
   * @returns the response carrying the file, or a not-found response
   */
  public async fetch(request: Request): Promise<Response> {
    return this.binding.fetch(request);
  }
}
