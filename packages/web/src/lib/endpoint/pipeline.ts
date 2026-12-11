/**
 * @packageDocumentation
 *
 * The one order every library runs a request in: refuse over a limit, authenticate,
 * read the input, handle, write the answer. A refusal thrown at any step (an
 * {@link ApiError}, or a `Response` the step chooses) becomes the answer; anything
 * else thrown goes to `onError`.
 */

import { problemFor } from './answer';
import type { Auth, Params } from './auth';
import type { Handle, RouteContext } from './handler';

/** A limit: the refusal for a request over it, or nothing when it may go on. */
export type Gate = (request: Request) => Promise<Response | undefined>;

/**
 * The steps a library supplies for one operation.
 *
 * @typeParam Caller - who is calling
 * @typeParam Input - what `read` produces
 * @typeParam Output - what `handle` produces
 * @public
 */
export interface Stages<Caller, Input, Output> {
  /** Refuses a caller over a limit, before anything else. Optional. */
  readonly limit?: Gate;
  /** Says who is calling. Throws to refuse. */
  readonly authenticate: Auth<Caller>['authenticate'];
  /** Reads and checks the input. Throws to refuse. */
  readonly read: (
    request: Request,
    params: Params,
    caller: Caller,
  ) => Input | Promise<Input>;
  /** Does the work. */
  readonly handle: Handle<Input, Caller, Output>;
  /** Turns the output into the response. */
  readonly write: (
    output: Output,
    request: Request,
  ) => Response | Promise<Response>;
}

/**
 * Runs one request through its stages.
 *
 * @typeParam Caller - who is calling
 * @typeParam Input - what `read` produces
 * @typeParam Output - what `handle` produces
 * @public
 */
export class Pipeline<Caller, Input, Output> {
  /**
   * Make a pipeline for one operation.
   *
   * @param stages - the steps
   * @param onError - answers anything thrown that is not a refusal; a problem document with a 500 by default
   */
  public constructor(
    private readonly stages: Stages<Caller, Input, Output>,
    private readonly onError: (error: unknown) => Response = problemFor,
  ) {}

  /**
   * Answer one request.
   *
   * @param request - the incoming request
   * @param route - the dynamic segments of its path
   * @returns the response
   */
  public async run(
    request: Request,
    route: RouteContext = {},
  ): Promise<Response> {
    try {
      const refused = await this.stages.limit?.(request);
      if (refused) {
        return refused;
      }
      const params = (await route.params) ?? {};
      const caller = await this.stages.authenticate(request, params);
      const input = await this.stages.read(request, params, caller);
      const output = await this.stages.handle({ input, caller });
      return await this.stages.write(output, request);
    } catch (error) {
      return error instanceof Response ? error : this.onError(error);
    }
  }
}
