/**
 * @packageDocumentation
 *
 * `configure_checks`. Everything the tool is lives here: what the catalogue says about
 * it, the arguments it accepts, and what it does when called.
 */

import { z } from 'zod';
import { toolArgs, toolEffects, toolResults } from '@/lib/mcp';
import { CHECKS, CheckCatalogue } from '@/domain/modules/checks';

import { DomainTool } from '../domain-tool';
import { CHECK_NAMES, DOMAIN } from '../schemas';
import type {
  ArgumentSpellings,
  ToolAnnotations,
  ToolArgs,
  ToolResult,
} from '@/lib/mcp';
import type { Domain } from '@/domain/modules/domains';
import type { ToolContent, ToolContext } from '../../tool-context';

const checkCatalogue = new CheckCatalogue();

export class ConfigureChecksTool extends DomainTool<'configure_checks'> {
  readonly name = 'configure_checks';

  readonly title = 'Choose checks';

  readonly description =
    "Chooses which checks run for one of the user's domains: `enable` and `disable` take check ids or group names (tls, owasp, seo, …), and `all` switches every check on first. Returns how many checks now run.";

  readonly input = z
    .object({
      domain: DOMAIN,
      all: z
        .boolean()
        .describe('Switch every check on before applying enable and disable.')
        .optional(),
      enable: CHECK_NAMES.describe(
        'Check ids or group names to switch on.',
      ).optional(),
      disable: CHECK_NAMES.describe(
        'Check ids or group names to switch off.',
      ).optional(),
    })
    .strict();

  readonly annotations: ToolAnnotations = toolEffects.writes({
    idempotent: true,
  });

  override readonly spellings: ArgumentSpellings = {
    aliases: { host: 'domain', url: 'domain', checks: 'enable' },
    listsOfText: ['enable', 'disable'],
  };

  protected override async handleForDomain(
    domain: Readonly<Domain>,
    args: ToolArgs,
    { user, graph }: ToolContext,
  ): Promise<ToolResult<ToolContent>> {
    const enable = checkCatalogue.expandSelection(
      toolArgs.stringListArg(args['enable']),
    );
    const disable = checkCatalogue.expandSelection(
      toolArgs.stringListArg(args['disable']),
    );
    const unknown = [...enable.unknown, ...disable.unknown];
    if (unknown.length > 0) {
      return toolResults.errorResult(
        `Not a check or a group: ${unknown
          .slice(0, 10)
          .map((name) => `"${name.slice(0, 80)}"`)
          .join(', ')}. Use list_checks to see the ids and groups.`,
      );
    }
    const start = args['all'] === true ? null : domain.checks;
    const chosen = checkCatalogue.applyChoice(start, {
      enable: enable.ids,
      disable: disable.ids,
    });
    await graph().domains.repository.setDomainChecks(
      user.id,
      domain.id,
      chosen,
    );
    const count = checkCatalogue.enabledChecks(chosen).length;
    const changed = [
      ...enable.ids
        .slice(0, 5)
        .map((id) => `on: ${graph().mcp.answers.checkName(id)}`),
      ...disable.ids
        .slice(0, 5)
        .map((id) => `off: ${graph().mcp.answers.checkName(id)}`),
    ];
    const scope =
      chosen === null
        ? `every check (${count})`
        : `${count} of ${CHECKS.length} checks`;
    const more =
      enable.ids.length + disable.ids.length > changed.length
        ? ', and more'
        : '';
    const changedText =
      changed.length > 0 ? ` Changed ${changed.join('; ')}${more}.` : '';
    return toolResults.textResult(
      `${domain.host} now runs ${scope}.${changedText}`,
    );
  }
}
