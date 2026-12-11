/**
 * @packageDocumentation
 *
 * `list_reports`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { READS, toolResults } from '@/lib/mcp';

import { intl } from '@/utils/intl';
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

export class ListReportsTool extends DomainTool<'list_reports'> {
  readonly name = 'list_reports';

  readonly title = 'List reports';

  readonly description =
    "Lists the saved reports of one of the user's domains, newest first, with their ids and counts.";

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
    const reports = await graph().reports.records.listReports(
      user.id,
      domain.id,
      100,
    );
    return toolResults.textResult(
      reports.length === 0
        ? `${domain.host} has no saved reports yet.`
        : [
            `${intl.countOf(reports.length, 'report')} for ${domain.host}, newest first:`,
            ...reports.map(
              (report) =>
                `- ${report.id} (${report.created_at}): ${graph().mcp.answers.tallyLine(report)}`,
            ),
          ].join('\n'),
    );
  }
}
