/**
 * @packageDocumentation
 *
 * The code that runs a `tools/call`. `ToolInvoker` takes the call's name and
 * arguments, finds the tool in the registry, checks the arguments against its
 * schema, runs the tool's `precheck` and `handle`, and returns the result. A
 * failure the app can explain to the assistant comes back as a result the
 * assistant can read; any other failure is thrown, for the router to turn into a
 * protocol error, and each backend failure is written to a `FailureLog` first.
 *
 * `invoker` holds `ToolInvoker` and the options and log it is built with.
 *
 * ```ts
 * import { ToolInvoker, ToolRegistry } from '@/lib/mcp';
 *
 * // CountItems stands for a tool written as the example of the tool folder.
 * const invoker = new ToolInvoker({
 *   registry: new ToolRegistry([new CountItems()]),
 *   failures: { explain: () => undefined },
 *   log: { record: (service, cause) => console.error(service, cause) },
 * });
 * ```
 */
export { ToolInvoker } from './invoker';
