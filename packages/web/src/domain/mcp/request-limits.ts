/**
 * @packageDocumentation
 *
 * The limits that protect the MCP endpoint from a caller who sends too much or
 * too often: a cap on how large a request body may be (read by the shared
 * streamed reader in `../http/body.ts`, which stops early instead of buffering
 * what it will refuse), and a per-user rate limit (the tools spec requires one
 * on tool invocations).
 */

import { z } from 'zod';

import { bodies } from '@/utils/body';
import { runtime } from '@/lib/cloudflare';
import { rateStore } from '@/domain/limits';
import { errorMessage, logError } from '@/utils/log';
import { RateLimiter } from '@/utils/limit';
import { systemClock } from '@/utils/clock';
import type { RateLimit, RateLimitStore } from '@/utils/limit';
import type { JsonBody } from '@/utils/body';
import type { Clock } from '@/utils/clock';
import type { User } from '@/domain/db';

/** The largest request body, in bytes. An import page is the biggest legitimate message and fits easily. */
export const MAX_BODY_BYTES = 1_048_576;

/** The most messages one POST may carry (older clients may batch; they run side by side). */
export const MAX_BATCH = 20;

/**
 * How many requests one user may make: tool calls are the costly ones (a Drive
 * round trip, sometimes a model call), so they get a tight budget; everything
 * else (listing tools, reading a view, the handshake) a much roomier one.
 */
export const MCP_RATE_LIMITS = {
  /** Calls to `tools/call`: two a second, on average. */
  toolCall: { name: 'mcp-tool-call', limit: 120, windowSeconds: 60 },
  /** Every other request that expects a reply. */
  request: { name: 'mcp-request', limit: 600, windowSeconds: 60 },
} as const satisfies Readonly<Record<string, RateLimit>>;

/** The fraction of requests that also sweep away idle counters. */
export const PURGE_PROBABILITY = 0.01;

/** How long, in seconds, a counter must have been idle before a sweep removes it. */
export const PURGE_IDLE_SECONDS = 3600;

/**
 * Read the request body as JSON, refusing anything over {@link MAX_BODY_BYTES}.
 * A declared `Content-Length` over the limit is refused without reading a byte;
 * a body with no declared length (chunked) is read piece by piece and dropped
 * as soon as it grows past the limit, so a big upload is never held in memory.
 * Text that is not valid UTF-8 or not valid JSON is `unparseable`.
 */
export async function readJsonBody(request: Request): Promise<JsonBody> {
  return bodies.json(request, MAX_BODY_BYTES);
}

/** Where the rate limiter keeps its counters and how it tells the time and rolls dice. */
export interface RateLimitDeps {
  /** The counters; a function so the database is only touched when a limit is checked. */
  readonly store: () => RateLimitStore;
  /** Where the time comes from. */
  readonly clock: Clock;
  /** A random number in [0, 1), for deciding when to sweep idle counters. */
  readonly random: () => number;
}

/** The real thing: counters in D1, the clock and `Math.random`. */
export function liveRateLimitDeps(): RateLimitDeps {
  return {
    store: rateStore,
    clock: systemClock,
    random: Math.random,
  };
}

/** A JSON-RPC message, as far as limiting it needs to read one. */
const MessageSchema = z.object({
  method: z.string().optional(),
  id: z.union([z.string(), z.number()]).optional(),
});

/**
 * The limits a body counts against: one per message that expects a reply, tool
 * calls on the tight budget and everything else on the roomy one. Each message
 * of a batch counts, so batching is no way round the limit.
 *
 * @param body - the parsed JSON body
 * @returns the limits to count
 */
function limitsFor(body: unknown): RateLimit[] {
  return (Array.isArray(body) ? body : [body]).flatMap((item) => {
    const message = MessageSchema.safeParse(item);
    if (!message.success || message.data.id === undefined) {
      return [];
    }
    return [
      message.data.method === 'tools/call'
        ? MCP_RATE_LIMITS.toolCall
        : MCP_RATE_LIMITS.request,
    ];
  });
}

/** The limit a caller is over, and how long until it frees up. */
export interface OverLimit {
  readonly limit: RateLimit;
  readonly retryAfterSeconds: number;
}

/**
 * Count the body's messages against `user`'s limits and return the limit that
 * is over, or null if all may go ahead. On roughly one request in a hundred this
 * also sweeps away counters idle for an hour. If the counters cannot be reached
 * the request goes ahead (and the fault is logged): the limit is a safeguard,
 * and a database hiccup should not take the endpoint down.
 *
 * @param user - who is calling
 * @param body - the parsed JSON body
 * @param deps - the counters, clock and dice
 * @returns the limit that is over, if any
 */
export async function checkRateLimits(
  user: Readonly<User>,
  body: unknown,
  deps: RateLimitDeps = liveRateLimitDeps(),
): Promise<OverLimit | null> {
  const limits =
    body === undefined ? [MCP_RATE_LIMITS.request] : limitsFor(body);
  if (limits.length === 0) {
    return null;
  }
  try {
    const limiter = new RateLimiter(deps.store(), deps.clock);
    const decisions = await Promise.all(
      limits.map(async (limit) => ({
        limit,
        decision: await limiter.check(limit, String(user.id)),
      })),
    );
    if (deps.random() < PURGE_PROBABILITY) {
      runtime.runInBackground(limiter.purge(PURGE_IDLE_SECONDS));
    }
    const [first] = decisions
      .flatMap(({ limit, decision }) =>
        decision.allowed
          ? []
          : [{ limit, retryAfterSeconds: decision.retryAfterSeconds }],
      )
      .toSorted((a, b) => b.retryAfterSeconds - a.retryAfterSeconds);
    return first ?? null;
  } catch (error) {
    logError({
      event: 'mcp.rate_limit_check_failed',
      error: errorMessage(error),
    });
    return null;
  }
}
