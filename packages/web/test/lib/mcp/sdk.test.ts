import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { serve } from '@/lib/mcp/sdk';
import type { ErasedTool } from '@/lib/mcp/definition';

const info = { name: 'test', version: '1.0.0' };

/**
 * A JSON-RPC call to the server, as a POST.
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

describe('serve', () => {
  it('passes the caller to each tool and sends its output as text and structured content', async () => {
    const tools = new Map<string, ErasedTool<string>>([
      [
        'who',
        {
          description: 'Who.',
          input: z.object({}),
          output: z.object({ name: z.string() }),
          handle: ({ caller }) => ({ name: caller }),
        },
      ],
    ]);
    const res = await serve(
      rpc('tools/call', { name: 'who', arguments: {} }),
      'ada',
      info,
      tools,
    );
    expect(await res.text()).toContain('"structuredContent":{"name":"ada"}');
  });

  it('lists each tool it was given by name and description', async () => {
    const tools = new Map<string, ErasedTool<string>>([
      [
        'who',
        {
          description: 'Who.',
          input: z.object({}),
          output: z.object({}),
          handle: () => ({}),
        },
      ],
    ]);
    const res = await serve(rpc('tools/list', {}), 'ada', info, tools);
    expect(await res.text()).toContain('"name":"who"');
  });
});
