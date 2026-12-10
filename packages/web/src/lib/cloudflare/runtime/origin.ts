/**
 * @packageDocumentation
 *
 * The app's public origin: the `APP_URL` setting when there is one, otherwise the origin of the incoming request.
 */

import { runtime } from './cloudflare';
import type { OriginResolver } from './resolver';

/**
 * The app's public origin: the `APP_URL` setting when there is one, otherwise
 * the origin of the incoming request (so localhost and the custom domain both
 * work with no configuration).
 *
 * @public
 */
export class AppOrigins implements OriginResolver {
  /**
   * Make the resolver.
   *
   * @param setting - where the `APP_URL` setting is read from
   */
  public constructor(private readonly setting: () => string | undefined) {}

  /**
   * The app's public origin for a request.
   *
   * @param request - the incoming request
   * @returns the app's public origin
   */
  public of(request: Request): string {
    return this.configured() ?? new URL(request.url).origin;
  }

  /**
   * Like {@link AppOrigins.of}, for Server Components, which get request
   * headers rather than a `Request`. The host is the request's own `Host`
   * header, which Cloudflare sets to the address the browser used;
   * `x-forwarded-host` is deliberately NOT read, because anyone can send it and
   * the answer is shown to people as "the address to add to your assistant".
   * The scheme comes from `x-forwarded-proto` only when it says `http` or
   * `https`.
   *
   * @param headers - the request's headers
   * @returns the app's public origin
   */
  public ofHeaders(headers: Headers): string {
    const configured = this.configured();
    if (configured) {
      return configured;
    }
    const host = headers.get('host') ?? 'localhost';
    const forwarded = headers.get('x-forwarded-proto');
    const local = host.startsWith('localhost') || host.startsWith('127.');
    const fallback = local ? 'http' : 'https';
    const proto =
      forwarded === 'http' || forwarded === 'https' ? forwarded : fallback;
    return `${proto}://${host}`;
  }

  /**
   * The origin in an `APP_URL` setting: `https://host`, whatever else the value
   * carries (a trailing slash or a path would otherwise end up in every
   * absolute URL built from it). `undefined` for nothing, or for a value that
   * is not an http(s) URL, which is ignored rather than trusted.
   *
   * @param setting - the raw `APP_URL` value
   * @returns the origin, or `undefined` when there is no usable setting
   */
  public ofSetting(setting: string | undefined): string | undefined {
    if (!setting) {
      return undefined;
    }
    try {
      const url = new URL(setting.trim());
      return url.protocol === 'https:' || url.protocol === 'http:'
        ? url.origin
        : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * The `APP_URL` setting as an origin, or `undefined` when it is not set or there is no Cloudflare context (tests, scripts).
   *
   * @returns the configured origin, or `undefined`
   */
  private configured(): string | undefined {
    try {
      return this.ofSetting(this.setting());
    } catch {
      return undefined;
    }
  }
}

/**
 * The origins of this app, from its `APP_URL` setting.
 *
 * @public
 */
export const appOrigins: OriginResolver & Pick<AppOrigins, 'ofSetting'> =
  new AppOrigins(() => runtime.env().APP_URL);
