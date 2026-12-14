/**
 * @packageDocumentation
 *
 * plumbline's MCP server: the official SDK's `McpServer` with this app's tools,
 * views and prompts registered on it. It lets an assistant (Claude, ChatGPT, …)
 * work with the user's domains: list them and the checks, read their reports,
 * remove sites and choose which checks run for each.
 *
 * The SDK owns the protocol (both eras, the envelope, validation, caching and
 * errors); this file only says what the server offers. What a tool is lives with
 * the tool (`tools/`), and what the server says about itself is in
 * `server-info.ts`.
 */

import {
  McpServer,
  fromJsonSchema,
  requireScopes,
} from '@modelcontextprotocol/server';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/server/validators/cf-worker';
import { z } from 'zod';

import { SCOPE_READ } from './app';
import { PROMPTS } from './prompts';
import { INSTRUCTIONS, SERVER_INFO } from './server-info';
import { TOOLS } from './tool-definitions';
import { APP_RESOURCES, RESOURCE_MIME_TYPE } from './ui-resources';
import type { ToolArgs, ToolResult } from '@/lib/mcp';
import type { ToolContent } from './tool-context';
import type { User } from '@/domain/modules/identity';

/** How long a client may reuse a list or a read: everything served changes only with a deploy. */
const CACHE_HINTS = {
  discover: { ttlMs: 3_600_000, cacheScope: 'public' },
  list: { ttlMs: 300_000, cacheScope: 'public' },
  read: { ttlMs: 900_000, cacheScope: 'public' },
} as const;

/**
 * The scope check for a call that needs `scopes`: the SDK answers a token
 * missing any of them with a 403 that names what to ask for.
 *
 * @param scopes - the scopes the call needs
 * @returns the option to register with, or nothing when no scope is needed
 */
function scopeChallengeOf(scopes: readonly string[]) {
  const [first, ...rest] = scopes;
  return first === undefined
    ? {}
    : { scopeChallenge: requireScopes(first, ...rest) };
}

/** Runs a tool by name for a caller. */
export type ToolRunner = (
  user: Readonly<User>,
  params: ToolArgs | undefined,
) => Promise<ToolResult<ToolContent>>;

/** Builds the server for one signed-in caller; the SDK asks for a fresh one on every request. */
export class McpServerFactory {
  readonly #runTool: ToolRunner;
  readonly #validator = new CfWorkerJsonSchemaValidator();

  /**
   * Make the factory.
   *
   * @param runTool - what runs a tool call
   */
  public constructor(runTool: ToolRunner) {
    this.#runTool = runTool;
  }

  /**
   * Build the server for one signed-in caller. Nothing here outlives the
   * request it serves.
   *
   * @param user - who is calling
   * @returns the server
   */
  public create(user: Readonly<User>): McpServer {
    const server = new McpServer(
      {
        ...SERVER_INFO,
        icons: SERVER_INFO.icons.map((icon) => ({
          ...icon,
          sizes: [...icon.sizes],
        })),
      },
      {
        instructions: INSTRUCTIONS,
        jsonSchemaValidator: this.#validator,
        cacheHints: {
          'server/discover': CACHE_HINTS.discover,
          'tools/list': CACHE_HINTS.list,
          'prompts/list': CACHE_HINTS.list,
          'resources/list': CACHE_HINTS.list,
          'resources/read': CACHE_HINTS.read,
        },
      },
    );
    // eslint-disable-next-line functional/no-loop-statements -- the server is built by registering each tool in turn
    for (const tool of TOOLS) {
      server.registerTool(
        tool.name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema: fromJsonSchema(tool.inputSchema, this.#validator),
          ...(tool.outputSchema
            ? {
                outputSchema: fromJsonSchema(
                  tool.outputSchema,
                  this.#validator,
                ),
              }
            : {}),
          annotations: tool.annotations,
          ...scopeChallengeOf(
            tool.securitySchemes.flatMap((scheme) => [...scheme.scopes]),
          ),
          _meta: { ...tool._meta, securitySchemes: tool.securitySchemes },
        },

        async (args) => {
          const result = await this.#runTool(user, {
            name: tool.name,
            arguments: args,
          });
          return {
            content: result.content.map((block) => ({ ...block })),
            ...(result.structuredContent
              ? { structuredContent: { ...result.structuredContent } }
              : {}),
            ...(result._meta ? { _meta: { ...result._meta } } : {}),
            ...(result.isError ? { isError: true } : {}),
          };
        },
      );
    }
    // eslint-disable-next-line functional/no-loop-statements -- the server is built by registering each view in turn
    for (const resource of APP_RESOURCES) {
      server.registerResource(
        resource.name,
        resource.uri,
        {
          description: resource.description,
          mimeType: RESOURCE_MIME_TYPE,
          _meta: { ...resource.meta },
          cacheHint: { ttlMs: 86_400_000, cacheScope: 'public' },
          scopeChallenge: requireScopes(SCOPE_READ),
        },
        async (uri) => ({
          contents: [
            {
              uri: uri.href,
              mimeType: RESOURCE_MIME_TYPE,
              text: resource.html,
              _meta: { ...resource.meta },
            },
          ],
        }),
      );
    }
    // eslint-disable-next-line functional/no-loop-statements -- the server is built by registering each prompt in turn
    for (const prompt of PROMPTS) {
      server.registerPrompt(
        prompt.name,
        {
          title: prompt.title,
          description: prompt.description,
          argsSchema: z.object(
            Object.fromEntries(
              prompt.arguments.map((argument) => [
                argument.name,
                argument.required
                  ? z.string().trim().min(1).describe(argument.description)
                  : z.string().optional().describe(argument.description),
              ]),
            ),
          ),
          scopeChallenge: requireScopes(SCOPE_READ),
        },
        (args) => ({
          description: prompt.description,
          messages: [
            {
              role: 'user' as const,
              content: { type: 'text' as const, text: prompt.text(args) },
            },
          ],
        }),
      );
    }
    return server;
  }
}
