/**
 * @packageDocumentation
 *
 * The prompts the MCP server offers. Hosts show them as slash commands (or a
 * menu of starting points), so a person can begin with "Audit a domain"
 * instead of working out which tools to ask for. A prompt is only a message:
 * it tells the assistant what the person wants and which tools to reach for,
 * and the assistant does the rest with the same tools it always has.
 *
 * Prompt arguments are always strings (the protocol has no other type), so an
 * optional one that is left out, blank or sent as `null` (what some clients put
 * for a field the person skipped) is simply not mentioned.
 */

/** One argument a prompt accepts. */
interface PromptArgument {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly required: boolean;
}

/** What a prompt needs: how it is listed, and how it turns arguments into the opening message. */
export interface Prompt {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly arguments: readonly PromptArgument[];
  readonly text: (args: Readonly<Record<string, string | undefined>>) => string;
}

/** The text of an argument, or nothing when it was left out or is blank. */
function given(
  args: Readonly<Record<string, string | undefined>>,
  name: string,
): string | undefined {
  const value = args[name]?.trim();
  return value || undefined;
}

/** Every prompt the server offers, in the order a host should list them. */
export const PROMPTS: readonly Prompt[] = [
  {
    name: 'audit-domain',
    title: 'Audit a domain',
    description:
      "Go through a domain's newest report: what failed, what to fix first, and how.",
    arguments: [
      {
        name: 'domain',
        title: 'Domain',
        description: 'The domain to audit, such as example.com.',
        required: true,
      },
    ],
    text: (args) =>
      `Look at the newest Plumbline report for ${given(args, 'domain') ?? ''} with get_report. ` +
      'Explain what failed and warned, grouped by what it is about, say which to fix first and why, ' +
      'and show the header, record or markup to change for each. If there is no report yet, use scan_domain to tell me how to run one.',
  },
  {
    name: 'my-domains',
    title: 'How are my domains doing?',
    description:
      'A short overview of every domain and how its newest scan went.',
    arguments: [],
    text: () =>
      'List my Plumbline domains with list_domains and tell me in a few lines how each one is doing, worst first.',
  },
  {
    name: 'choose-checks',
    title: 'Choose the checks for a domain',
    description:
      'Pick which groups of checks run for a domain, such as only security headers and TLS.',
    arguments: [
      {
        name: 'domain',
        title: 'Domain',
        description: 'The domain to set up, such as example.com.',
        required: true,
      },
      {
        name: 'focus',
        title: 'Focus',
        description:
          "What matters for it, such as 'security' or 'SEO and social cards'.",
        required: false,
      },
    ],
    text: (args) => {
      const focus = given(args, 'focus');
      return (
        `Help me choose which Plumbline checks run for ${given(args, 'domain') ?? ''}. ` +
        `Use list_checks to see the groups, ${
          focus ? `keep the ones about ${focus}, ` : 'suggest a sensible set, '
        }and switch them with configure_checks once I agree.`
      );
    },
  },
];
