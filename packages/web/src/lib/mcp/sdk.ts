/**
 * @packageDocumentation
 *
 * Builds the Model Context Protocol server for one caller and serves one request
 * with it. The protocol itself (the JSON-RPC envelope, the handshake, the tool
 * listing and calls) is the official SDK's; this file only registers the tools.
 * A new server is built for each request, so nothing from one caller reaches
 * another.
 */

import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { z } from 'zod';

import type { ErasedTool } from './definition';

/** The name and version a server reports about itself. */
export interface ServerInfo {
  /** The server's name. */
  readonly name: string;
  /** The server's version. */
  readonly version: string;
}

/**
 * Registers each tool on a new server. A tool's result is parsed with its output
 * schema, and sent as both text and structured content.
 *
 * @typeParam Caller - who is calling
 * @param info - what the server says about itself
 * @param tools - the tools, by name
 * @param caller - who is calling
 * @returns the server
 */
function serverFor<Caller>(
  info: ServerInfo,
  tools: ReadonlyMap<string, ErasedTool<Caller>>,
  caller: Caller,
): McpServer {
  const server = new McpServer(info);
  // eslint-disable-next-line functional/no-loop-statements -- the server is built by registering each tool in turn
  for (const [name, tool] of tools) {
    server.registerTool(
      name,
      {
        description: tool.description,
        inputSchema: tool.input,
        outputSchema: tool.output,
      },
      async (args: unknown) => {
        const output = await tool.handle({ input: args, caller });
        const structured = z
          .record(z.string(), z.unknown())
          .parse(tool.output.parse(output));
        return {
          content: [{ type: 'text', text: JSON.stringify(structured) }],
          structuredContent: structured,
        };
      },
    );
  }
  return server;
}

/**
 * Serve one request with a server built for `caller`.
 *
 * @typeParam Caller - who is calling
 * @param request - the MCP request, already authenticated
 * @param caller - who is calling
 * @param info - what the server says about itself
 * @param tools - the tools, by name
 * @returns the SDK's response
 */
export async function serve<Caller>(
  request: Request,
  caller: Caller,
  info: ServerInfo,
  tools: ReadonlyMap<string, ErasedTool<Caller>>,
): Promise<Response> {
  return createMcpHandler(() => serverFor(info, tools, caller)).fetch(request);
}
