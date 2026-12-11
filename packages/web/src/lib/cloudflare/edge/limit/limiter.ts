/**
 * @packageDocumentation
 *
 * Counting each request against its class's Workers Rate Limiting binding and
 * refusing the ones over the limit. The limiter fails open: a missing binding
 * (local development, tests) or one that throws lets the request through.
 */

import { ClientAddress } from '../address';
import { BindingLimiter } from '../../limiter/limiter';
import { isBinding, logCounterFailure } from './binding';
import { CounterKeys } from './keys';
import { RefusalResponses } from './refusal';
import { GenericRequestClasses } from './generic';
import type { EdgeLimitEnv, EdgeLimiterOptions } from './options';
import type { AddressResolver } from '../address';
import type { EdgeLimits } from './classes';

/**
 * Refuses the requests that are over their limit.
 *
 * @public
 */
export class EdgeLimiter {
  /** How a caller's network is worked out. */
  private readonly addresses: AddressResolver;
  /** Makes the counter keys. */
  private readonly keys: CounterKeys;
  /** Writes the refusals. */
  private readonly refusals = new RefusalResponses();

  /** The limits with the generic classes added, when the app named the generic paths. */
  private readonly resolved: EdgeLimits;

  /**
   * Make the limiter.
   *
   * @param options - the limits and how callers are told apart
   */
  public constructor(private readonly options: EdgeLimiterOptions) {
    this.addresses = options.addresses ?? new ClientAddress();
    this.keys = new CounterKeys(this.addresses);
    const { generic, classes, classify } = options.limits;
    const sorter = generic ? new GenericRequestClasses(generic) : undefined;
    this.resolved = sorter
      ? {
          ...options.limits,
          classes: { ...generic?.classes, ...classes },
          classify: (request) =>
            classify(request) ?? sorter.kindOf(new URL(request.url).pathname),
        }
      : options.limits;
  }

  /**
   * The limits this limiter counts against.
   *
   * @returns the limits this limiter counts against
   */
  public get limits(): EdgeLimits {
    return this.resolved;
  }

  /**
   * The refusal to send if the request is over a limit, or null if it may go
   * on. A request is counted in its own class and, when the class counts a
   * person or a token (which a caller can make up), in the overall bucket for
   * its address as well.
   *
   * @param request - the incoming request
   * @param env - the Worker's bindings
   * @returns the refusal to send, or `null` when the request may go on
   */
  public async refusal(
    request: Request,
    env: EdgeLimitEnv,
  ): Promise<Response | null> {
    const limits = this.resolved;
    const found = limits.classify(request);
    if (found === undefined || request.method === 'OPTIONS') {
      return null;
    }
    const spec = limits.classes[found];
    if (spec === undefined) {
      return null;
    }
    if (
      !(await this.allowed(
        env,
        spec.binding,
        await this.keys.keyFor(
          spec.counted,
          request.headers,
          limits.sessionCookie,
        ),
      ))
    ) {
      return this.refusals.tooManyRequests(spec.style, spec.periodSeconds);
    }
    const { overallBinding } = limits;
    if (overallBinding !== undefined && spec.counted !== 'address') {
      const overall = `a:${this.addresses.callerSubject(request.headers)}`;
      if (!(await this.allowed(env, overallBinding, overall))) {
        return this.refusals.tooManyRequests(spec.style, spec.periodSeconds);
      }
    }
    return null;
  }

  /**
   * Ask a binding whether `key` may go ahead; a missing or failing binding says yes.
   *
   * @param env - the Worker's bindings
   * @param binding - the name of the binding
   * @param key - what is counted
   * @returns `true` when the key may go ahead
   */
  async allowed(
    env: EdgeLimitEnv,
    binding: string,
    key: string,
  ): Promise<boolean> {
    const candidate = env[binding];
    if (!isBinding(candidate)) {
      return true;
    }
    try {
      return await new BindingLimiter(candidate).limit(key);
    } catch (error) {
      (this.options.onCounterFailure ?? logCounterFailure)(binding, error);
      return true;
    }
  }
}
