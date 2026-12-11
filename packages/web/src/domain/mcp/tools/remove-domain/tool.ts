/**
 * @packageDocumentation
 *
 * `remove_domain`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { toolEffects, toolResults } from '@/lib/mcp';

import { DomainTool } from '../domain-tool';
import { DOMAIN } from '../schemas';
import type {
  ArgumentSpellings,
  ToolAnnotations,
  ToolArgs,
  ToolResult,
} from '@/lib/mcp';
import type { Domain } from '@/domain/modules/domains';
import type { ToolContent, ToolContext } from '../../tool-context';

export class RemoveDomainTool extends DomainTool<'remove_domain'> {
  readonly name = 'remove_domain';

  readonly title = 'Remove a domain';

  readonly description =
    "Removes a domain from the user's list, with all of its saved reports.";

  readonly input = z
    .object({
      domain: DOMAIN,
    })
    .strict();

  readonly annotations: ToolAnnotations = toolEffects.writes({
    destructive: true,
    idempotent: true,
  });

  override readonly spellings: ArgumentSpellings = {
    aliases: { host: 'domain', url: 'domain' },
  };

  protected override async handleForDomain(
    domain: Readonly<Domain>,
    _args: ToolArgs,
    { user, graph }: ToolContext,
  ): Promise<ToolResult<ToolContent>> {
    await graph().domains.repository.deleteDomain(user.id, domain.id);
    await graph().reports.records.deleteReportsOf(user.id, domain.id);
    return toolResults.textResult(
      `Removed ${domain.host} and its saved reports.`,
    );
  }
}
