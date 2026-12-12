/**
 * @packageDocumentation
 *
 * `get_domain`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { READS, toolResults } from '@/lib/mcp';
import { CHECKS, CheckCatalogue } from '@/domain/modules/checks';

import { DomainTool } from '../domain-tool';
import { DOMAIN } from '../schemas';
import type {
  ArgumentSpellings,
  ToolAnnotations,
  ToolArgs,
  ToolResult,
} from '@/lib/mcp';
import type { ToolContent, ToolContext } from '../../tool-context';
import type { Domain } from '@/domain/modules/domains';

const checkCatalogue = new CheckCatalogue();

export class GetDomainTool extends DomainTool<'get_domain'> {
  readonly name = 'get_domain';

  readonly title = 'Show a domain';

  readonly description =
    "Shows one of the user's domains: which checks run for it (or that all do), the ones switched off, and how its newest scan went.";

  readonly input = z
    .object({
      domain: DOMAIN,
    })
    .strict();

  readonly annotations: ToolAnnotations = READS;

  override readonly spellings: ArgumentSpellings = {
    aliases: { host: 'domain', url: 'domain' },
  };

  protected override async handleForDomain(
    domain: Readonly<Domain>,
    _args: ToolArgs,
    { user, graph }: ToolContext,
  ): Promise<ToolResult<ToolContent>> {
    const on = checkCatalogue.enabledChecks(domain.checks);
    const off = CHECKS.filter((check) => !on.includes(check.id));
    const offMore = off.length > 100 ? `, and ${off.length - 100} more` : '';
    const [latest] = await graph().reports.records.listReports(
      user.id,
      domain.id,
      1,
    );
    return toolResults.textResult(
      [
        `${domain.host} (id ${domain.id}), added ${domain.created_at}.`,
        domain.checks === null
          ? `Every check runs (${CHECKS.length}).`
          : `${on.length} of ${CHECKS.length} checks run.`,
        ...(off.length > 0
          ? [
              `Switched off: ${off
                .slice(0, 100)
                .map((check) => check.id)
                .join(', ')}${offMore}.`,
            ]
          : []),
        latest
          ? `Newest scan ${latest.created_at}: ${graph().mcp.answers.tallyLine(latest)}.`
          : 'Not scanned yet.',
        `Page: ${graph().mcp.answers.domainLink(domain)}`,
      ].join('\n'),
    );
  }
}
