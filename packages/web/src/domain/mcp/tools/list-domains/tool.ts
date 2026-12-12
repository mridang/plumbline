/**
 * @packageDocumentation
 *
 * `list_domains`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { McpTool, READS } from '@/lib/mcp';
import { CHECKS, CheckCatalogue } from '@/domain/modules/checks';

import { DOMAIN_LIST_OUTPUT_SCHEMA, viewMeta, NoArguments } from '../schemas';
import { DOMAIN_LIST_RESOURCE_URI } from '../../ui-resources';
import type {
  JsonSchema,
  ToolAnnotations,
  ToolArgs,
  ToolResult,
} from '@/lib/mcp';
import type { ToolContent, ToolContext } from '../../tool-context';

const checkCatalogue = new CheckCatalogue();

export class ListDomainsTool extends McpTool<
  'list_domains',
  ToolContext,
  ToolContent
> {
  readonly name = 'list_domains';

  readonly title = 'List domains';

  readonly description =
    "Lists the user's domains, with how many checks run for each and how its newest scan went.";

  readonly input = NoArguments.schema;

  override readonly outputSchema: JsonSchema = DOMAIN_LIST_OUTPUT_SCHEMA;

  override readonly meta = viewMeta(
    DOMAIN_LIST_RESOURCE_URI,
    'Listing your domains…',
    'Here they are',
  );

  readonly annotations: ToolAnnotations = READS;

  override readonly backend = 'the database';

  override async handle(
    _args: ToolArgs,
    { user, graph }: ToolContext,
  ): Promise<ToolResult<ToolContent>> {
    const domains = await graph().domains.repository.listDomains(user.id);
    const rows = await Promise.all(
      domains.map(async (domain) => {
        const [latest] = await graph().reports.records.listReports(
          user.id,
          domain.id,
          1,
        );
        return {
          domain,
          checks: checkCatalogue.enabledChecks(domain.checks).length,
          ...(latest ? { latest } : {}),
        };
      }),
    );
    return graph().mcp.answers.domainListResult(rows, CHECKS.length);
  }
}
