/**
 * @packageDocumentation
 *
 * The tools a server offers, and the catalogue that describes them to an
 * assistant. `ToolRegistry` holds the tools and finds one by its name, and the
 * names are checked when the registry is built, so a name that is registered
 * twice does not compile. `ToolCatalogue` turns the registry into the list an
 * assistant reads, with each tool's annotations and the sign-in scope its calls
 * need, as set by a `ScopePolicy`.
 *
 * `registry` holds `ToolRegistry`, and `catalogue` holds `ToolCatalogue` and the
 * shapes of its entries.
 *
 * ```ts
 * import { ReadWriteScopes, ToolCatalogue, ToolRegistry } from '@/lib/mcp';
 *
 * // CountItems stands for a tool written as the example of the tool folder.
 * const registry = new ToolRegistry([new CountItems()]);
 * const catalogue = new ToolCatalogue(
 *   registry,
 *   new ReadWriteScopes('reports:read', 'reports:write'),
 * );
 * ```
 */
export { ToolCatalogue } from './catalogue';
export { ToolRegistry } from './registry';
export type { NameOf } from './registry';
