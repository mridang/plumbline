import { createMcpHandler } from '@modelcontextprotocol/server';
import { Pipeline } from '@/lib/endpoint';
import { bodies } from '@/utils/body';
import { DEFAULT_MAX_BODY_BYTES } from './options';
import { failure, refusal } from './responses';
import type { McpHttpOptions } from './options';
import type { Token } from './token';

/**
 * Steps 5 to 8 for a request whose token is good. Each refusal is a thrown
 * `Response`, which the pipeline sends as it is.
 *
 * @typeParam Caller - who is calling
 * @param options - the endpoint's configuration
 * @param verified - the request, as the guard passed it on
 * @param token - the token the guard checked
 * @returns the protocol server's reply
 */
export async function serveVerified<Caller>(
  options: McpHttpOptions<Caller>,
  verified: Request,
  token: Token,
): Promise<Response> {
  const pipeline = new Pipeline<Caller, unknown, Response>(
    {
      authenticate: async () => {
        const caller = await options.caller(token);
        if (caller === undefined) {
          // The token is good but its person is gone: the client must sign in again.
          throw refusal(401, 'Authorization required', {
            'WWW-Authenticate':
              'Bearer error="invalid_token", error_description="The access token belongs to nobody"',
          });
        }
        return caller;
      },
      read: async (request) => {
        const body = await bodies.json(
          request,
          options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
        );
        if (body.kind === 'too-large') {
          throw refusal(413, 'Request body too large.');
        }
        if (body.kind !== 'ok') {
          throw refusal(400, 'Parse error');
        }
        return body.value;
      },
      handle: async ({ input, caller }) => {
        const over = await options.limit?.(caller, input);
        if (over) {
          throw refusal(
            429,
            `Rate limit reached: at most ${over.limit.limit} requests of this kind every ${over.limit.windowSeconds} seconds.`,
            { 'Retry-After': String(over.retryAfterSeconds) },
          );
        }
        return createMcpHandler(() => options.server(caller), {
          onerror: (error) => options.logs.protocol(error),
        }).fetch(verified, {
          authInfo: {
            token: '',
            clientId: token.clientId,
            scopes: [...token.scopes],
            ...(token.expiresAt ? { expiresAt: token.expiresAt } : {}),
          },
          parsedBody: input,
        });
      },
      write: (response) => response,
    },
    (error) => failure(options.logs, error, {}),
  );
  return pipeline.run(verified);
}
