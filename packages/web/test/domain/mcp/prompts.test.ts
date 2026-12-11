import { describe, expect, it } from '@jest/globals';

import { PROMPTS } from '@/domain/mcp/prompts';
import { TOOLS } from '@/domain/mcp/tool-definitions';

/** Matches a kebab-case name. */
const KEBAB_CASE_NAME = /^[a-z]+(?:-[a-z]+)*$/u;

/** The opening message's text. */
function textOf(name: string, args: Record<string, string> = {}): string {
  return PROMPTS.find((p) => p.name === name)?.text(args) ?? '';
}

describe('PROMPTS', () => {
  it('lists the prompts in the order a host should show them', () => {
    expect(PROMPTS.map((p) => p.name)).toEqual([
      'audit-domain',
      'my-domains',
      'choose-checks',
    ]);
  });

  it('give every prompt a title, a description and described arguments', () => {
    for (const prompt of PROMPTS) {
      expect(prompt.title).not.toBe('');
      expect(prompt.description).not.toBe('');
      for (const argument of prompt.arguments) {
        expect(argument.description).not.toBe('');
      }
    }
  });

  it('have unique, slash-command-friendly names', () => {
    const names = PROMPTS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(KEBAB_CASE_NAME);
    }
  });

  it('only send the assistant to tools that exist', () => {
    const tools = TOOLS.map((t) => t.name) as readonly string[];
    const texts = [
      textOf('audit-domain', { domain: 'example.com' }),
      textOf('my-domains'),
      textOf('choose-checks', { domain: 'example.com', focus: 'tls' }),
      textOf('choose-checks', { domain: 'example.com' }),
    ];
    const mentioned = texts.flatMap((text) =>
      Array.from(text.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/gu), (m) => m[0]),
    );
    expect(mentioned.length).toBeGreaterThan(0);
    for (const name of mentioned) {
      expect(tools).toContain(name);
    }
  });
});

describe('a prompt’s text', () => {
  it('names the domain to audit', () => {
    expect(textOf('audit-domain', { domain: 'example.com' })).toContain(
      'report for example.com with get_report',
    );
  });

  it('trims the domain it is given', () => {
    expect(textOf('audit-domain', { domain: '  example.com  ' })).toBe(
      textOf('audit-domain', { domain: 'example.com' }),
    );
  });

  it('asks for an overview, worst first', () => {
    expect(textOf('my-domains')).toContain('worst first');
  });

  it('keeps the checks about the focus the person gave', () => {
    expect(
      textOf('choose-checks', { domain: 'example.com', focus: 'security' }),
    ).toContain('keep the ones about security');
  });

  it('suggests a set when no focus is given', () => {
    expect(textOf('choose-checks', { domain: 'example.com' })).toContain(
      'suggest a sensible set',
    );
  });

  it('ignores a blank optional argument', () => {
    expect(
      textOf('choose-checks', { domain: 'a.com', focus: ' '.repeat(3) }),
    ).toBe(textOf('choose-checks', { domain: 'a.com' }));
  });
});
