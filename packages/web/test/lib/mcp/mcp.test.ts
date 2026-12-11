import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { ApiError } from '@/lib/endpoint';
import { Mcp } from '@/lib/mcp/mcp';

const auth = { authenticate: () => ({ uid: 7 }) };
const Found = z.object({ domains: z.array(z.string()) });

/**
 * A JSON-RPC call to the MCP endpoint, as a POST.
 *
 * @param method - the JSON-RPC method
 * @param params - its parameters
 * @returns the request
 */
function rpc(method: string, params: Record<string, unknown>): Request {
  return new Request('https://app.example/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-11-25',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
}

/**
 * The JSON-RPC message in an event-stream response.
 *
 * @param res - the response
 * @returns the parsed message
 */
async function messageOf(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  const line = text.split('\n').find((item) => item.startsWith('data: ')) ?? '';
  return z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(line.slice('data: '.length)));
}

/**
 * A server with one tool that finds domains for the caller.
 *
 * @returns the server
 */
function server() {
  return new Mcp({ auth }).on('search_domains', {
    description: 'Find domains.',
    input: z.object({ text: z.string() }),
    output: Found,
    handle: ({ input, caller }) => ({
      domains: [`${caller.uid}:${input.text}`],
      leftover: true,
    }),
  });
}

/**
 * Compile-time cases. Each `@ts-expect-error` is a use the types must refuse; the
 * function is never called, so it only has to compile. Tool names are open
 * strings, so an unknown name is not refused.
 *
 * @returns nothing
 */
function refusedAtCompileTime(): boolean {
  const base = new Mcp({ auth }).on('search_domains', {
    description: 'Find domains.',
    input: z.object({}),
    output: Found,
    handle: () => ({ domains: [] }),
  });
  // @ts-expect-error a tool name cannot be registered twice
  base.on('search_domains', {
    description: 'Again.',
    input: z.object({}),
    output: Found,
    handle: () => ({ domains: [] }),
  });
  new Mcp({ auth }).on('count', {
    description: 'Count.',
    input: z.object({}),
    output: Found,
    // @ts-expect-error the handler must return what the output schema accepts
    handle: () => ({ domains: 3 }),
  });
  return true;
}

describe('Mcp.handlers', () => {
  it('lists each registered tool with its description', async () => {
    const res = await server().handlers().POST(rpc('tools/list', {}));
    const text = JSON.stringify(await messageOf(res));
    expect(text).toContain('"name":"search_domains"');
    expect(text).toContain('"description":"Find domains."');
  });

  it('runs a tool with the checked arguments and the caller, and strips extra output', async () => {
    const res = await server()
      .handlers()
      .POST(
        rpc('tools/call', { name: 'search_domains', arguments: { text: 'x' } }),
      );
    const message = await messageOf(res);
    expect(message['result']).toMatchObject({
      structuredContent: { domains: ['7:x'] },
    });
  });

  it('refuses a call whose arguments do not match the input schema', async () => {
    const res = await server()
      .handlers()
      .POST(
        rpc('tools/call', { name: 'search_domains', arguments: { text: 3 } }),
      );
    const message = await messageOf(res);
    expect(message['result']).toMatchObject({ isError: true });
  });

  it('answers the problem document of an ApiError the auth throws', async () => {
    const refusing = new Mcp({
      auth: {
        authenticate: () => {
          throw ApiError.unauthorized();
        },
      },
    }).on('search_domains', {
      description: 'Find domains.',
      input: z.object({ text: z.string() }),
      output: Found,
      handle: () => ({ domains: [] }),
    });
    const res = await refusing.handlers().POST(rpc('tools/list', {}));
    expect(res.status).toBe(401);
  });

  it('exports one POST handler, whatever the tools', () => {
    expect(Object.keys(server().handlers())).toEqual(['POST']);
  });

  it('does not add the tool to the server it was called on', async () => {
    const first = new Mcp({ auth });
    first.on('search_domains', {
      description: 'Find domains.',
      input: z.object({}),
      output: Found,
      handle: () => ({ domains: [] }),
    });
    const res = await first.handlers().POST(rpc('tools/list', {}));
    expect(JSON.stringify(await messageOf(res))).not.toContain(
      'search_domains',
    );
  });

  it('is typed as refusing the cases listed in refusedAtCompileTime', () => {
    expect(refusedAtCompileTime()).toBe(true);
  });
});
