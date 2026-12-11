/**
 * @packageDocumentation
 *
 * A Model Context Protocol server, served from one URL. Each tool is registered
 * with `.on(name, definition)`, which returns a new server with the tool added;
 * a tool name registered twice does not compile. `.handlers()` returns the one
 * `POST` route handler that the protocol uses.
 */

import { Pipeline } from '@/lib/endpoint';
import { serve } from './sdk';
import type { z } from 'zod';

import type { Auth, RouteHandler } from '@/lib/endpoint';

import type { ErasedTool, ToolDefinition } from './definition';
import type { ServerInfo } from './sdk';

/**
 * What an MCP server is built with.
 *
 * @typeParam Caller - who is calling
 * @public
 */
export interface McpOptions<Caller> {
  /** Says who is calling; throws to refuse. */
  readonly auth: Auth<Caller>;
  /** The name and version the server reports; `mcp` and `0.0.0` by default. */
  readonly info?: ServerInfo;
}

/** The one route handler an MCP server exposes. */
export interface McpRoutes {
  /** The protocol's POST. */
  readonly POST: RouteHandler;
}

/** The name and version reported when none is given. */
const DEFAULT_INFO: ServerInfo = { name: 'mcp', version: '0.0.0' };

/**
 * An MCP server with its tools.
 *
 * @typeParam Caller - who is calling
 * @typeParam Routes - the tools registered so far (a type, not a value)
 * @public
 */
export class Mcp<Caller, Routes extends object = object> {
  /**
   * Make a server with no tools yet.
   *
   * @param options - the auth and the server's name
   * @param table - the tools registered so far
   */
  public constructor(
    private readonly options: McpOptions<Caller>,
    private readonly table: ReadonlyMap<string, ErasedTool<Caller>> = new Map(),
  ) {}

  /**
   * Register a tool. Returns a new server; the one called is not changed.
   *
   * @param name - the tool's name, which must not be registered already
   * @param definition - the tool
   * @returns the server with the tool added
   */
  public on<K extends string, I extends z.ZodType, O extends z.ZodType>(
    name: Exclude<K, keyof Routes>,
    definition: ToolDefinition<I, O, Caller>,
  ): Mcp<Caller, Routes & Record<K, ToolDefinition<I, O, Caller>>> {
    return new Mcp(
      this.options,
      new Map([
        ...this.table,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the schemas' types are erased here; the SDK checks the arguments with the same schema and the output is parsed with its own before it is sent
        [name, definition as unknown as ErasedTool<Caller>],
      ]),
    );
  }

  /**
   * The route handler: the one POST the protocol uses.
   *
   * @returns the handler
   */
  public handlers(): McpRoutes {
    const pipeline = new Pipeline<Caller, Request, Response>({
      authenticate: async (request, params) =>
        this.options.auth.authenticate(request, params),
      read: (request) => request,
      handle: async ({ input, caller }) =>
        serve(input, caller, this.options.info ?? DEFAULT_INFO, this.table),
      write: (response) => response,
    });
    const handlePost: RouteHandler = async (request) => pipeline.run(request);
    return { POST: handlePost };
  }
}
