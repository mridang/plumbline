import type { Auth, Gate } from '@/lib/endpoint';

/**
 * What an API is built with.
 *
 * @typeParam Caller - who is calling
 * @public
 */
export interface ApiOptions<Caller> {
  /** Says who is calling; throws to refuse. */
  readonly auth: Auth<Caller>;
  /** The app's public origin for a request, which absolute links are built on. */
  readonly origin?: (request: Request) => string;
  /** Refuses a caller over a limit, before anything else. */
  readonly limit?: Gate;
  /** Answers anything thrown that is not a refusal; a 500 by default. */
  readonly onError?: (error: unknown) => Response;
}
