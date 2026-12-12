import { describe, expect, it } from '@jest/globals';
import {
  CHECKS,
  CONTROLS,
  DISPLAY_GROUPS,
  INTRO,
  OPT_IN_NOTE,
  PROFILES,
  RULE_SET_DEFS,
  SECTIONS,
  TAGS,
  TARGETS,
  TIERS,
} from '@/domain/modules/checks/model';
import {
  CheckBrowser,
  CheckCatalogue,
  GROUPS,
  RuleSets,
} from '@/domain/modules/checks/service';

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

const checkCatalogue = new CheckCatalogue();

/** Matches http url prefix. */
const HTTP_URL_PREFIX = /^https?:\/\//u;

/** Matches year month format. */
const YEAR_MONTH_FORMAT = /^\d{4}-\d{2}$/u;

const ALL = CHECKS.map((check) => check.id);

describe('CHECKS', () => {
  it('lists the checks of the hints package', () => {
    expect(CHECKS.length).toBeGreaterThan(50);
  });

  it('is sorted by id', () => {
    expect(ALL).toEqual(ALL.toSorted((a, b) => Number(a > b) - Number(a < b)));
  });

  it('has no id twice', () => {
    expect(new Set(ALL).size).toBe(ALL.length);
  });

  it('gives every check a name, a description, a section and a group', () => {
    expect(
      CHECKS.filter(
        (check) =>
          check.name === '' ||
          check.description === '' ||
          check.section === '' ||
          check.groups.length === 0,
      ),
    ).toEqual([]);
  });

  it('says who usually fixes every check', () => {
    expect(CHECKS.filter((check) => !check.fixer)).toEqual([]);
  });

  it('gives every origin a source, a title, an address and a summary', () => {
    expect(
      CHECKS.flatMap((check) => check.origins).filter(
        (origin) =>
          origin.source === '' ||
          origin.title === '' ||
          !HTTP_URL_PREFIX.test(origin.url) ||
          origin.summary === '',
      ),
    ).toEqual([]);
  });

  it('keeps the upstream origins of the checks taken from elsewhere', () => {
    expect(CHECKS.some((check) => check.origins.length > 0)).toBe(true);
  });
});

describe('SECTIONS', () => {
  it('lists the sections in report order, each described and with who fixes it', () => {
    expect(SECTIONS.map((s) => s.order)).toEqual(
      SECTIONS.map((_, index) => index),
    );
    expect(
      SECTIONS.filter(
        (s) => s.title === '' || s.description === '' || !s.fixer,
      ),
    ).toEqual([]);
  });

  it('holds the section of every check', () => {
    const ids = new Set(SECTIONS.map((s) => s.id));
    expect(CHECKS.filter((check) => !ids.has(check.section))).toEqual([]);
  });
});

describe('checksPerSection', () => {
  it('counts every check once, under its section', () => {
    const counts = checkCatalogue.checksPerSection();
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(CHECKS.length);
    const first = CHECKS[0];
    expect(counts.get(first?.section ?? '')).toBe(
      CHECKS.filter((check) => check.section === first?.section).length,
    );
  });
});

describe('GROUPS', () => {
  it('is sorted and has each name once', () => {
    expect(GROUPS).toEqual(
      [...new Set(GROUPS)].toSorted((a, b) => Number(a > b) - Number(a < b)),
    );
  });

  it('names the sections, tags, targets, tiers, sources and old groups', () => {
    expect(GROUPS).toEqual(
      expect.arrayContaining([
        ...SECTIONS.map((section) => section.id),
        ...TAGS,
        ...TARGETS,
        ...TIERS,
        'owasp',
        'tls',
        'security-headers',
      ]),
    );
  });
});

describe('the taxonomy of a check', () => {
  it('gives every check a display group, a tier, a target, a control and a month', () => {
    const groups = new Set(DISPLAY_GROUPS.map((group) => group.id));
    for (const check of CHECKS) {
      expect({ id: check.id, ok: groups.has(check.group) }).toEqual({
        id: check.id,
        ok: true,
      });
      expect(TIERS).toContain(check.tier);
      expect(TARGETS).toContain(check.target);
      expect(CONTROLS).toContain(check.control);
      expect(check.added).toMatch(YEAR_MONTH_FORMAT);
      expect(check.since).toBeGreaterThanOrEqual(1);
    }
  });

  it('lists every section under one display group', () => {
    const listed = DISPLAY_GROUPS.flatMap((group) => group.sections);
    expect(listed.toSorted((a, b) => Number(a > b) - Number(a < b))).toEqual(
      SECTIONS.map((s) => s.id).toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    );
    for (const section of SECTIONS) {
      expect(typeof section.default_on).toBe('boolean');
      expect(section.group_title.length).toBeGreaterThan(1);
    }
  });

  it('lists profile members that are checks', () => {
    for (const profile of PROFILES) {
      expect(
        profile.members.filter((id) => !checkCatalogue.isCheckId(id)),
      ).toEqual([]);
    }
  });

  it('says how to fix every recommended check', () => {
    for (const check of CHECKS.filter((c) => c.tier === 'recommended')) {
      expect({ id: check.id, fix: check.how_to_fix?.fix }).toEqual({
        id: check.id,
        fix: expect.any(String),
      });
    }
  });

  it('introduces every section and the rules', () => {
    for (const section of SECTIONS) {
      expect(section.intro.length).toBeGreaterThan(20);
    }
    expect(INTRO.length).toBeGreaterThan(0);
    expect(OPT_IN_NOTE).toContain('plumbline:');
  });
});

describe('findCheck', () => {
  it('finds a check by its id', () => {
    expect(checkCatalogue.findCheck('csp')?.name).toBe(
      'Content Security Policy',
    );
  });

  it('finds nothing for an unknown id', () => {
    expect(checkCatalogue.findCheck('nope')).toBeUndefined();
  });

  it('does not mistake an inherited name for a check', () => {
    expect(checkCatalogue.findCheck('constructor')).toBeUndefined();
  });
});

describe('isCheckId', () => {
  it('knows a check', () => {
    expect(checkCatalogue.isCheckId('csp')).toBe(true);
  });

  it('does not take a group for a check', () => {
    expect(checkCatalogue.isCheckId('owasp')).toBe(false);
  });
});

describe('checksInGroup', () => {
  it('holds the checks of a source group', () => {
    const owasp = checkCatalogue.checksInGroup('owasp');
    expect(owasp.length).toBeGreaterThan(0);
    expect(owasp.every((c) => c.groups.includes('owasp'))).toBe(true);
    expect(owasp).toHaveLength(
      CHECKS.filter((c) => c.groups.includes('owasp')).length,
    );
  });

  it('reads a section, a tag, a target, a tier and a control', () => {
    expect(
      checkCatalogue.checksInGroup('section:hardening').map((c) => c.section),
    ).toEqual(checkCatalogue.checksInGroup('hardening').map(() => 'hardening'));
    expect(
      checkCatalogue
        .checksInGroup('tag:seo')
        .every((c) => c.tags.includes('seo')),
    ).toBe(true);
    expect(
      checkCatalogue
        .checksInGroup('target:mail')
        .every((c) => c.target === 'mail'),
    ).toBe(true);
    expect(
      checkCatalogue
        .checksInGroup('tier:recommended')
        .every((c) => c.tier === 'recommended'),
    ).toBe(true);
    expect(
      checkCatalogue
        .checksInGroup('control:dns')
        .every((c) => c.control === 'dns'),
    ).toBe(true);
  });

  it('reads a tag that is also a section as the larger tag', () => {
    expect(checkCatalogue.checksInGroup('seo').map((c) => c.id)).toEqual(
      checkCatalogue.checksInGroup('tag:seo').map((c) => c.id),
    );
    const section = new Set(
      checkCatalogue.checksInGroup('section:seo').map((c) => c.id),
    );
    const tagged = new Set(
      checkCatalogue.checksInGroup('tag:seo').map((c) => c.id),
    );
    expect([...section].every((id) => tagged.has(id))).toBe(true);
  });

  it('reads an old group name through its alias', () => {
    expect(checkCatalogue.checksInGroup('https-tls').map((c) => c.id)).toEqual(
      checkCatalogue.checksInGroup('section:https').map((c) => c.id),
    );
    expect(
      checkCatalogue.checksInGroup('security-headers').length,
    ).toBeGreaterThan(checkCatalogue.checksInGroup('section:https').length);
  });

  it('is empty for a name that does not exist or a kind with a wrong name', () => {
    expect(checkCatalogue.checksInGroup('nope')).toEqual([]);
    expect(checkCatalogue.checksInGroup('section:nope')).toEqual([]);
    expect(checkCatalogue.checksInGroup('colour:red')).toEqual([]);
  });
});

describe('isGroup', () => {
  it('knows a selector and refuses anything else', () => {
    expect(checkCatalogue.isGroup('tag:seo')).toBe(true);
    expect(checkCatalogue.isGroup('owasp')).toBe(true);
    expect(checkCatalogue.isGroup('csp')).toBe(false);
    expect(checkCatalogue.isGroup('nope')).toBe(false);
  });
});

describe('enabledChecks', () => {
  it('runs every check when none were chosen', () => {
    expect(checkCatalogue.enabledChecks(null)).toEqual(ALL);
  });

  it('runs the chosen checks', () => {
    expect(checkCatalogue.enabledChecks(['csp', 'etag'])).toEqual([
      'csp',
      'etag',
    ]);
  });

  it('drops a chosen check that no longer exists', () => {
    expect(checkCatalogue.enabledChecks(['csp', 'gone'])).toEqual(['csp']);
  });

  it('runs nothing when an empty list was chosen', () => {
    expect(checkCatalogue.enabledChecks([])).toEqual([]);
  });
});

describe('applyChoice', () => {
  it('switches a check off from every check', () => {
    expect(checkCatalogue.applyChoice(null, { disable: ['csp'] })).toEqual(
      ALL.filter((id) => id !== 'csp'),
    );
  });

  it('switches a check on', () => {
    expect(checkCatalogue.applyChoice(['etag'], { enable: ['csp'] })).toEqual([
      'csp',
      'etag',
    ]);
  });

  it('keeps the catalogue’s order', () => {
    expect(checkCatalogue.applyChoice([], { enable: ['etag', 'csp'] })).toEqual(
      ['csp', 'etag'],
    );
  });

  it('stores every check as null, so checks added later run too', () => {
    expect(checkCatalogue.applyChoice(['csp'], { enable: ALL })).toBeNull();
  });

  it('keeps null when nothing changes', () => {
    expect(checkCatalogue.applyChoice(null, {})).toBeNull();
  });

  it('switches off what is both enabled and disabled', () => {
    expect(
      checkCatalogue.applyChoice([], { enable: ['csp'], disable: ['csp'] }),
    ).toEqual([]);
  });

  it('ignores ids that are not checks', () => {
    expect(checkCatalogue.applyChoice([], { enable: ['nope'] })).toEqual([]);
  });

  it('drops stored ids of checks that no longer exist', () => {
    expect(checkCatalogue.applyChoice(['gone', 'csp'], {})).toEqual(['csp']);
  });
});

describe('expandSelection', () => {
  it('keeps a check id', () => {
    expect(checkCatalogue.expandSelection(['csp'])).toEqual({
      ids: ['csp'],
      unknown: [],
    });
  });

  it('expands a group into its checks', () => {
    expect(checkCatalogue.expandSelection(['tls']).ids).toEqual(
      checkCatalogue.checksInGroup('tls').map((c) => c.id),
    );
    expect(checkCatalogue.expandSelection(['section:email']).ids).toEqual(
      checkCatalogue.checksInGroup('section:email').map((c) => c.id),
    );
  });

  it('names what is neither a check nor a group', () => {
    expect(checkCatalogue.expandSelection(['csp', 'nope']).unknown).toEqual([
      'nope',
    ]);
  });

  it('lists a check once even when named twice or through a group', () => {
    const [first] = checkCatalogue.checksInGroup('tls');
    const { ids } = checkCatalogue.expandSelection([
      first?.id ?? '',
      'tls',
      first?.id ?? '',
    ]);
    expect(ids.filter((id) => id === first?.id)).toHaveLength(1);
  });

  it('expands nothing from an empty list', () => {
    expect(checkCatalogue.expandSelection([])).toEqual({
      ids: [],
      unknown: [],
    });
  });
});

const members = (id: string): readonly string[] =>
  ruleSets.findRuleSet(id)?.members ?? [];

describe('the rule sets', () => {
  it('have each name once, in the plumbline: namespace', () => {
    const ids = RULE_SET_DEFS.map((set) => set.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith('plumbline:'))).toBe(true);
  });

  it('start with the default, and hold only checks of the catalogue', () => {
    expect(RULE_SET_DEFS[0]?.id).toBe('plumbline:recommended');
    const known = new Set(CHECKS.map((check) => check.id));
    for (const set of RULE_SET_DEFS) {
      expect(set.members.filter((id) => !known.has(id))).toEqual([]);
      expect(set.title).toBeTruthy();
      expect(set.description).toBeTruthy();
      expect(set.members).toEqual(
        set.members.toSorted((a, b) => Number(a > b) - Number(a < b)),
      );
    }
  });

  it('hold every check in plumbline:all', () => {
    expect(members('plumbline:all')).toEqual(
      CHECKS.map((check) => check.id).toSorted(
        (a, b) => Number(a > b) - Number(a < b),
      ),
    );
  });

  it('make advanced a superset of recommended, and keep experimental apart', () => {
    const advanced = new Set(members('plumbline:advanced'));
    for (const id of members('plumbline:recommended')) {
      expect(advanced.has(id)).toBe(true);
    }
    const experimental = members('plumbline:experimental');
    expect(experimental).toEqual(
      CHECKS.filter((check) => check.tier === 'experimental')
        .map((check) => check.id)
        .toSorted((a, b) => Number(a > b) - Number(a < b)),
    );
    for (const id of experimental) {
      expect(advanced.has(id)).toBe(false);
    }
  });

  it('make recommended the union of the recommended sets of the default sections', () => {
    const expected = SECTIONS.filter((section) => section.default_on)
      .flatMap((section) => members(`plumbline:${section.id}/recommended`))
      .toSorted((a, b) => Number(a > b) - Number(a < b));
    expect(members('plumbline:recommended')).toEqual(expected);
  });

  it('give every section a recommended, an advanced and an experimental set', () => {
    for (const section of SECTIONS) {
      const recommended = members(`plumbline:${section.id}/recommended`);
      const advanced = members(`plumbline:${section.id}/advanced`);
      const experimental = members(`plumbline:${section.id}/experimental`);
      const own = CHECKS.filter((check) => check.section === section.id);
      expect(recommended).toEqual(
        own
          .filter((c) => c.tier === 'recommended')
          .map((c) => c.id)
          .toSorted((a, b) => Number(a > b) - Number(a < b)),
      );
      expect(advanced).toHaveLength(
        own.filter((c) => c.tier !== 'experimental').length,
      );
      expect(experimental).toHaveLength(
        own.filter((c) => c.tier === 'experimental').length,
      );
      expect(
        ruleSets.findRuleSet(`plumbline:${section.id}/advanced`)?.section,
      ).toBe(section.id);
    }
  });

  it('make each profile the union of the sets it extends', () => {
    for (const profile of PROFILES) {
      const union = new Set(profile.extends.flatMap((part) => members(part)));
      expect(members(profile.id)).toEqual(
        [...union].toSorted((a, b) => Number(a > b) - Number(a < b)),
      );
    }
  });

  it('say in words what each set is and when to use it', () => {
    for (const set of RULE_SET_DEFS) {
      expect(set.summary.length).toBeGreaterThan(10);
      expect(set.whenToUse.length).toBeGreaterThan(10);
    }
  });

  it('list the profiles by hand', () => {
    for (const profile of PROFILES) {
      expect(members(profile.id)).toEqual(
        profile.members.toSorted((a, b) => Number(a > b) - Number(a < b)),
      );
      expect(ruleSets.findRuleSet(profile.id)?.kind).toBe('profile');
    }
  });

  it('know nothing of a name that is not a set', () => {
    expect(ruleSets.findRuleSet('plumbline:nope')).toBeUndefined();
  });
});
