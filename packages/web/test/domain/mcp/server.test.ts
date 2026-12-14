import { describe, expect, it } from '@jest/globals';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { McpServerFactory } from '@/domain/mcp/server';
import type { ToolRunner } from '@/domain/mcp/server';
import type { User } from '@/domain/modules/identity';

const user: User = {
  id: 1,
  email: 'a@b.com',
  name: null,
  picture: null,
  created_at: 'now',
  updated_at: 'now',
};

/** What the tests read of an answer. */
const AnswerSchema = z.object({
  result: z
    .object({
      tools: z
        .array(
          z.object({ name: z.string(), inputSchema: z.object({}).loose() }),
        )
        .optional(),
      prompts: z.array(z.object({ name: z.string() })).optional(),
      resources: z.array(z.object({ uri: z.string() })).optional(),
      content: z
        .array(z.object({ type: z.string(), text: z.string() }))
        .optional(),
    })
    .optional(),
});

/** The runner of a call that must not reach a tool. */
const unused: ToolRunner = async () => {
  throw new Error('no tool runs here');
};

const READER = {
  token: 't',
  clientId: 'c',
  scopes: ['checks:read'],
};

/** Send one JSON-RPC message to the server the way an assistant's HTTP client does. */
async function rpc(
  method: string,
  params: Record<string, unknown> = {},
  runTool?: ConstructorParameters<typeof McpServerFactory>[0],
) {
  const handler = createMcpHandler(() =>
    new McpServerFactory(runTool ?? unused).create(user),
  );
  const res = await handler.fetch(
    new Request('https://plumbline.test/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }),
    { authInfo: READER },
  );
  const text = await res.text();
  const data = text
    .split('\n')
    .find((line) => line.startsWith('data: '))
    ?.slice('data: '.length);
  return AnswerSchema.parse(JSON.parse(data ?? text));
}

/**
 * Runs `run` with the schema compiler of the Ajv checker refused, as Cloudflare
 * Workers refuse code generated from strings. Only Ajv's generated code is
 * refused: other code that builds functions (such as Zod's fast path) still runs.
 */
async function withoutSchemaCompilation<T>(run: () => Promise<T>): Promise<T> {
  const original = globalThis.Function;
  const guarded = new Proxy(original, {
    construct(target, args: unknown[]) {
      const sources = args.map(String);
      if (sources.some((source) => source.includes('scope.schema'))) {
        throw new EvalError(
          'Code generation from strings disallowed for this context',
        );
      }
      return new target(...sources);
    },
  });
  Reflect.set(globalThis, 'Function', guarded);
  try {
    return await run();
  } finally {
    Reflect.set(globalThis, 'Function', original);
  }
}

describe('the MCP server', () => {
  it('lists the tools without generating schema checkers at runtime', async () => {
    const { result } = await withoutSchemaCompilation(async () =>
      rpc('tools/list'),
    );
    expect(result?.tools?.length).toBeGreaterThan(0);
  });

  it('lists the tools with their schemas, hints and scopes', async () => {
    const { result } = await rpc('tools/list');
    expect(result?.tools?.map((tool) => tool.name)).toEqual([
      'list_checks',
      'list_domains',
      'list_repositories',
      'get_domain',
      'get_report',
      'list_reports',
      'scan_domain',
      'remove_domain',
      'configure_checks',
    ]);
    expect(result?.tools?.every((tool) => 'type' in tool.inputSchema)).toBe(
      true,
    );
  });

  it('runs a tool as the caller and hands back what it answered', async () => {
    const { result } = await rpc(
      'tools/call',
      { name: 'list_checks', arguments: {} },
      async (caller, params) => ({
        content: [
          { type: 'text', text: `${caller.email} ${String(params?.['name'])}` },
        ],
      }),
    );
    expect(result?.content).toEqual([
      { type: 'text', text: 'a@b.com list_checks' },
    ]);
  });

  it('refuses a write tool to a caller who only holds the read scope', async () => {
    const handler = createMcpHandler(() =>
      new McpServerFactory(unused).create(user),
    );
    const res = await handler.fetch(
      new Request('https://plumbline.test/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'remove_domain', arguments: { domain: 'a.com' } },
        }),
      }),
      { authInfo: READER },
    );
    expect(res.status).toBe(403);
  });

  it('lists the prompts', async () => {
    const { result } = await rpc('prompts/list');
    expect(result?.prompts?.map((prompt) => prompt.name)).toEqual([
      'audit-domain',
      'my-domains',
      'choose-checks',
    ]);
  });

  it('lists the views', async () => {
    const { result } = await rpc('resources/list');
    expect(result?.resources).toHaveLength(2);
    expect(
      result?.resources?.every((resource) => resource.uri.startsWith('ui://')),
    ).toBe(true);
  });
});
