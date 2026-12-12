import { describe, expect, it } from '@jest/globals';

import { CheckBrowser } from '@/domain/modules/checks/browse';
import { CHECKS, SECTIONS } from '@/domain/modules/checks/catalogue';
import { RuleSets } from '@/domain/modules/checks/sets';

const checkBrowser = new CheckBrowser();
const ruleSets = new RuleSets();

/** An object with each key present and set to `undefined`. */
const unset = <K extends string>(...keys: K[]): Record<K, undefined> =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as Record<K, undefined>, which the values it was built from or the checks around it establish
  Object.fromEntries(keys.map((key) => [key, undefined])) as Record<
    K,
    undefined
  >;

describe('parseView', () => {
  it('is empty when the address says nothing', () => {
    expect(checkBrowser.parseView({})).toEqual({ q: '' });
  });

  it('reads the text, the tier, the open rule and the fold state', () => {
    const rule = CHECKS[0]!.id;
    expect(
      checkBrowser.parseView({
        q: ' tls ',
        tier: 'advanced',
        rule,
        open: 'all',
      }),
    ).toEqual({ q: 'tls', tier: 'advanced', rule, open: 'all' });
  });

  it('drops what it does not know and takes the first of a repeat', () => {
    expect(
      checkBrowser.parseView({
        tier: 'loud',
        rule: 'nope',
        open: 'some',
        q: ['a', 'b'],
      }),
    ).toEqual({ q: 'a' });
  });
});

describe('queryOf', () => {
  it('is empty for an empty view', () => {
    expect(checkBrowser.queryOf({ q: '' })).toBe('');
  });

  it('writes what is set, lets a change override and removes with undefined', () => {
    const view = { q: 'tls', tier: 'advanced' as const, rule: 'hsts' };
    expect(checkBrowser.queryOf(view)).toBe('?q=tls&tier=advanced&rule=hsts');
    expect(checkBrowser.queryOf(view, unset('tier', 'rule'))).toBe('?q=tls');
    expect(checkBrowser.queryOf(view, { open: 'all' })).toContain('open=all');
  });
});

describe('addresses', () => {
  it('map a set to a path and back', () => {
    expect(checkBrowser.setPath('plumbline:recommended')).toBe(
      '/checks/sets/recommended',
    );
    expect(checkBrowser.setPath('plumbline:seo/advanced')).toBe(
      '/checks/sets/seo/advanced',
    );
    expect(checkBrowser.setOfSegments(['seo', 'advanced'])).toBe(
      'plumbline:seo/advanced',
    );
    expect(checkBrowser.setOfSegments(['recommended'])).toBe(
      'plumbline:recommended',
    );
    expect(checkBrowser.setOfSegments(['nope'])).toBeUndefined();
  });

  it('give an area and a tag a path', () => {
    expect(checkBrowser.areaPath('https')).toBe('/checks/areas/https');
    expect(checkBrowser.tagPath('seo')).toBe('/checks/tags/seo');
  });
});

describe('the rules of a view', () => {
  it('take the rules of a set, an area and a tag', () => {
    const set = ruleSets.findRuleSet('plumbline:recommended')!;
    expect(checkBrowser.rulesOfSet(set.id).map((c) => c.id)).toEqual(
      CHECKS.filter((c) => set.members.includes(c.id)).map((c) => c.id),
    );
    const area = SECTIONS[0]!.id;
    expect(
      checkBrowser.rulesOfArea(area).every((c) => c.section === area),
    ).toBe(true);
    expect(
      checkBrowser.rulesOfTag('seo').every((c) => c.tags.includes('seo')),
    ).toBe(true);
    expect(checkBrowser.rulesOfSet('plumbline:nope')).toEqual([]);
  });

  it('filter by text over id, name, description and tags, and by tier', () => {
    const all = checkBrowser.rulesOfSet('plumbline:all');
    const hsts = checkBrowser.filterRules(all, { q: 'strict-transport' });
    expect(hsts.map((c) => c.id)).toContain('hsts');
    expect(checkBrowser.filterRules(all, { q: 'STRICT TRANSPORT' })).toEqual(
      hsts,
    );
    expect(checkBrowser.filterRules(all, { q: 'zzzz-nothing' })).toEqual([]);
    const experimental = checkBrowser.filterRules(all, {
      q: '',
      tier: 'experimental',
    });
    expect(experimental.every((c) => c.tier === 'experimental')).toBe(true);
    expect(checkBrowser.filterRules(all, { q: '' })).toEqual(all);
  });

  it('group by area in report order and by subsection by name', () => {
    const groups = checkBrowser.byArea(
      checkBrowser.rulesOfSet('plumbline:all'),
    );
    expect(groups.map((g) => g.section.id)).toEqual(
      SECTIONS.map((s) => s.id).filter((id) =>
        CHECKS.some((c) => c.section === id),
      ),
    );
    const subs = checkBrowser.bySubsection(
      checkBrowser.rulesOfArea(SECTIONS[0]!.id),
    );
    expect(subs.map((g) => g.subsection)).toEqual(
      subs
        .map((g) => g.subsection)
        .toSorted((a, b) => Number(a > b) - Number(a < b)),
    );
    expect(subs.flatMap((g) => g.rules)).toHaveLength(
      checkBrowser.rulesOfArea(SECTIONS[0]!.id).length,
    );
  });

  it('count the tiers', () => {
    const rules = checkBrowser.rulesOfSet('plumbline:all');
    const counts = checkBrowser.tierCounts(rules);
    expect(counts.recommended + counts.advanced + counts.experimental).toBe(
      rules.length,
    );
  });
});

describe('what a rule shows', () => {
  it('leaves out the tag that is its own area, and lists the selectors that reach it', () => {
    const check = CHECKS.find(
      (c) => c.section === 'seo' && c.tags.includes('seo'),
    )!;
    expect(checkBrowser.topicTags(check)).not.toContain('seo');
    expect(checkBrowser.selectorsFor(check)).toEqual(
      expect.arrayContaining([
        'section:seo',
        'tag:seo',
        `target:${check.target}`,
        `control:${check.control}`,
      ]),
    );
  });

  it('writes a month in full and returns an odd one as it is', () => {
    expect(checkBrowser.formatMonth('2026-06')).toBe('June 2026');
    expect(checkBrowser.formatMonth('soon')).toBe('soon');
  });

  it('writes the lines that turn a set on', () => {
    expect(checkBrowser.yamlFor('plumbline:recommended')).toBe(
      'extends: plumbline:recommended',
    );
    expect(checkBrowser.yamlFor('plumbline:all')).toBe(
      'extends: plumbline:all',
    );
    expect(checkBrowser.yamlFor('plumbline:email/recommended')).toBe(
      'extends:\n  - plumbline:recommended\n  - plumbline:email/recommended',
    );
  });
});
