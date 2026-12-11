/**
 * @packageDocumentation
 *
 * Counting each request against its class's Workers Rate Limiting binding and
 * refusing the ones over the limit. The limiter fails open: a missing binding
 * (local development, tests) or one that throws lets the request through.
 */

import { errorMessage, logError } from '@/utils/log';
import { ClientAddress } from '../address/client';
import { BindingLimiter } from '../../limiter/limiter';
import { CounterKeys } from './keys';
import { RefusalResponses } from './refusal';
import { GENERIC_CLASSES } from './classes';
import { GenericRequestClasses } from './generic';
import type { LimitBinding } from '../../limiter/limiter';
import type { EdgeLimits } from './classes';
import type { AddressResolver } from '../address/resolver';

/**
 * The bindings the Worker may have; absent ones are skipped.
 *
 * @public
 */
export type EdgeLimitEnv = Readonly<Record<string, unknown>>;

/**
 * The overall per-address bucket every request outside the static files also counts against.
 *
 * @public
 */
export const OVERALL_BINDING = 'RL_ADDRESS';

/**
 * What an {@link EdgeLimiter} is built from.
 *
 * @public
 */
export interface EdgeLimiterOptions {
  /** The classes, the rule that sorts requests into them, and the session cookie. */
  readonly limits: EdgeLimits;
  /** How a caller's network is worked out; {@link ClientAddress} by default. */
  readonly addresses?: AddressResolver;
  /** Told when a counter could not be reached; logs the failure by default. */
  readonly onCounterFailure?: (binding: string, error: unknown) => void;
}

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
    const { generic, classes, classify, sessionCookie } = options.limits;
    const sorter = generic ? new GenericRequestClasses(generic) : undefined;
    this.resolved = sorter
      ? {
          classes: { ...GENERIC_CLASSES, ...classes },
          classify: (request) =>
            classify(request) ?? sorter.kindOf(new URL(request.url).pathname),
          sessionCookie,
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
    if (spec.counted !== 'address') {
      const overall = `a:${this.addresses.callerSubject(request.headers)}`;
      if (!(await this.allowed(env, OVERALL_BINDING, overall))) {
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
  private async allowed(
    env: EdgeLimitEnv,
    binding: string,
    key: string,
  ): Promise<boolean> {
    const candidate = env[binding];
    if (!this.isBinding(candidate)) {
      return true;
    }
    try {
      return await new BindingLimiter(candidate).limit(key);
    } catch (error) {
      (this.options.onCounterFailure ?? this.logFailure)(binding, error);
      return true;
    }
  }

  /** Log that a counter could not be reached. */
  private readonly logFailure = (binding: string, error: unknown): void => {
    logError({
      event: 'edge-limit.counter-failed',
      binding,
      error: errorMessage(error),
    });
  };

  /**
   * Whether `value` is a usable binding.
   *
   * @param value - what the environment holds under the name
   * @returns `true` when the value is a usable binding
   */
  private isBinding(value: unknown): value is LimitBinding {
    return (
      typeof value === 'object' &&
      value !== null &&
      'limit' in value &&
      typeof value.limit === 'function'
    );
  }
}
