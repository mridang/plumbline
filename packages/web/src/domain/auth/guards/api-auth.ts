/**
 * @packageDocumentation
 *
 * Who is calling the REST API: the signed-in person behind the session cookie.
 * Because a cookie is sent automatically, a request that changes anything must
 * also come from our own pages (`Sec-Fetch-Site`); anything else is refused. Each
 * guard answers with the caller, or throws the problem to send back.
 */

import { ApiError } from '@/lib/api';
import { SameOriginPolicy } from './same-origin';
import type { OriginResolver } from '@/lib/cloudflare';
import type { SessionService } from '../session';
import type { User } from '../repository';

/** Methods that change nothing, so another site may make them. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The outcome of a guard: the caller, or the response to send instead. */
export type Auth<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly response: Response };

/** Finds the caller of a REST request, or refuses it. */
export class ApiAuth {
  readonly #sessions: SessionService;
  readonly #origins: OriginResolver;

  /**
   * Make the guard.
   *
   * @param sessions - finds who is signed in
   * @param origins - works out this site's origin
   */
  public constructor(sessions: SessionService, origins: OriginResolver) {
    this.#sessions = sessions;
    this.#origins = origins;
  }

  /**
   * The live person's id.
   *
   * @param request - the request
   * @returns the id
   * @throws {ApiError} a 403 for a cross-site write, a 401 when nobody is signed in
   */
  public async liveUid(request: Request): Promise<number> {
    return this.#authenticate(request, async () =>
      this.#sessions.liveSessionUid(request.headers),
    );
  }

  /**
   * The person's record.
   *
   * @param request - the request
   * @returns the person
   * @throws {ApiError} a 403 for a cross-site write, a 401 when nobody is signed in
   */
  public async user(request: Request): Promise<User> {
    return this.#authenticate(request, async () =>
      this.#sessions.currentUser(request.headers),
    );
  }

  /**
   * The live person's id, for code that answers with a response rather than throwing.
   *
   * @param request - the request
   * @returns the id or the refusal
   */
  public async requireLiveUid(request: Request): Promise<Auth<number>> {
    return this.#outcome(async () => this.liveUid(request));
  }

  /**
   * The person's record, for code that answers with a response rather than throwing.
   *
   * @param request - the request
   * @returns the person or the refusal
   */
  public async requireUser(request: Request): Promise<Auth<User>> {
    return this.#outcome(async () => this.user(request));
  }

  /**
   * Whether a request that changes things came from another site.
   *
   * @param request - the request
   * @returns true when it is cross-site
   */
  #crossSite(request: Request): boolean {
    return (
      !SAFE_METHODS.has(request.method) &&
      !new SameOriginPolicy(this.#origins.of(request)).allows(request.headers)
    );
  }

  /**
   * Run the cross-site check, then `identify`.
   *
   * @param request - the request
   * @param identify - finds the caller
   * @returns the caller
   * @throws {ApiError} a 403 for a cross-site write, a 401 when nobody is signed in
   */
  async #authenticate<T>(
    request: Request,
    identify: () => Promise<T | null>,
  ): Promise<T> {
    if (this.#crossSite(request)) {
      throw ApiError.forbidden('Cross-site requests are not allowed.');
    }
    const caller = await identify();
    if (caller === null) {
      throw ApiError.unauthorized();
    }
    return caller;
  }

  /**
   * Run a guard and turn its refusal into a response.
   *
   * @param run - the guard
   * @returns the caller, or the refusal as a response
   */
  async #outcome<T>(run: () => Promise<T>): Promise<Auth<T>> {
    try {
      return { ok: true, value: await run() };
    } catch (error) {
      if (error instanceof ApiError) {
        return { ok: false, response: error.toResponse() };
      }
      throw error;
    }
  }
}
