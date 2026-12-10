/**
 * @packageDocumentation
 *
 * Every tool this app offers. Adding one means writing its class beside this
 * file and naming it here; nothing else holds a list to keep in step.
 */

import { ToolRegistry } from '@/lib/mcp';
import { ListChecksTool } from './list-checks/tool';
import { ListDomainsTool } from './list-domains/tool';
import { ListRepositoriesTool } from './list-repositories/tool';
import { GetDomainTool } from './get-domain/tool';
import { GetReportTool } from './get-report/tool';
import { ListReportsTool } from './list-reports/tool';
import { ScanDomainTool } from './scan-domain/tool';
import { RemoveDomainTool } from './remove-domain/tool';
import { ConfigureChecksTool } from './configure-checks/tool';
import type { NameOf } from '@/lib/mcp';
import type { ToolContent, ToolContext } from '../tool-context';

export { ListChecksTool } from './list-checks/tool';
export { ListDomainsTool } from './list-domains/tool';
export { ListRepositoriesTool } from './list-repositories/tool';
export { GetDomainTool } from './get-domain/tool';
export { GetReportTool } from './get-report/tool';
export { ListReportsTool } from './list-reports/tool';
export { ScanDomainTool } from './scan-domain/tool';
export { RemoveDomainTool } from './remove-domain/tool';
export { ConfigureChecksTool } from './configure-checks/tool';

/**
 * Every tool, in the order the catalogue lists them. Declared `as const` so
 * that {@link ToolName} is the union of the real names rather than `string`.
 */
const TOOLS = [
  new ListChecksTool(),
  new ListDomainsTool(),
  new ListRepositoriesTool(),
  new GetDomainTool(),
  new GetReportTool(),
  new ListReportsTool(),
  new ScanDomainTool(),
  new RemoveDomainTool(),
  new ConfigureChecksTool(),
] as const;

/** The name of one of this app's tools. */
export type ToolName = NameOf<typeof TOOLS>;

/** Every tool this app offers, looked up by name. */
export const TOOL_REGISTRY = new ToolRegistry<
  ToolName,
  ToolContext,
  ToolContent
>(TOOLS);
