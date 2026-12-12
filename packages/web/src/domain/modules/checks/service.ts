/**
 * @packageDocumentation
 *
 * What is done with the catalogue: finding a check, working out which
 * checks a name or a choice stands for, looking up a rule set, and browsing
 * the checks for the rules pages. The data itself is in `model.ts`.
 */

import { intl } from '@/utils/intl';
import { aliases } from '../../../../dist/catalogue';
import {
  CHECKS,
  CONTROLS,
  OVERVIEW_PATH,
  RULE_SET_DEFS,
  SECTIONS,
  TAGS,
  TARGETS,
  TIERS,
} from './model';
import type {
  Check,
  RuleSetDefinition,
  Section,
  Selection,
  SearchParams,
  Tier,
  View,
} from './model';

/** The checks by id. */
const BY_ID: ReadonlyMap<string, Check> = new Map(
  CHECKS.map((check) => [check.id, check]),
);

/** The groups checks list: the sources and the old topics. */
const CHECK_GROUPS: ReadonlySet<string> = new Set(
  CHECKS.flatMap((check) => check.groups),
);

/** What a selector looks at. */
type SelectorKind =
  'section' | 'tag' | 'target' | 'control' | 'tier' | 'source' | 'group';

/** The names each kind of selector accepts. */
const KINDS: Readonly<
  Record<Exclude<SelectorKind, 'group'>, readonly string[]>
> = {
  section: SECTIONS.map((section) => section.id),
  tag: TAGS,
  target: TARGETS,
  control: CONTROLS,
  tier: TIERS,
  source: [...CHECK_GROUPS],
};

/** Old names that stand for selectors, as the hints package maps them. */
const ALIASES: Readonly<Record<string, readonly string[]>> = aliases;

/** One resolved selector. */
interface Selector {
  readonly kind: SelectorKind;
  readonly value: string;
}

/**
 * Read a selector written with its kind, such as `tag:seo`.
 *
 * @param name - the name to read
 * @returns the selector, or undefined when it has no kind or the value is not known for that kind
 */
function prefixed(name: string): Selector | undefined {
  const colon = name.indexOf(':');
  if (colon === -1) {
    return undefined;
  }
  const kind = name.slice(0, colon);
  const value = name.slice(colon + 1);
  const known = (
    ['section', 'tag', 'target', 'control', 'tier', 'source'] as const
  ).find(
    (selectorKind) =>
      selectorKind === kind && KINDS[selectorKind].includes(value),
  );
  return known ? { kind: known, value } : undefined;
}

/**
 * The selectors a name stands for: a selector with its kind, or a bare tag,
 * section, target, tier, control, source or old group name, or an alias.
 *
 * @param name - the name to resolve
 * @returns its selectors, or undefined when it names none
 */
function selectorsOf(name: string): readonly Selector[] | undefined {
  const given = prefixed(name);
  if (given) {
    return [given];
  }
  const bare = (['tag', 'section', 'target', 'tier', 'control'] as const).find(
    (kind) => KINDS[kind].includes(name),
  );
  if (bare) {
    return [{ kind: bare, value: name }];
  }
  const alias = ALIASES[name];
  if (alias) {
    return alias.flatMap((selector) => prefixed(selector) ?? []);
  }
  return CHECK_GROUPS.has(name) ? [{ kind: 'group', value: name }] : undefined;
}

/**
 * Whether a selector picks a check.
 *
 * @param selector - the selector
 * @param check - the check
 * @returns whether the check matches
 */
function picks(selector: Selector, check: Check): boolean {
  switch (selector.kind) {
    case 'section': {
      return check.section === selector.value;
    }
    case 'tag': {
      return check.tags.includes(selector.value);
    }
    case 'target': {
      return check.target === selector.value;
    }
    case 'control': {
      return check.control === selector.value;
    }
    case 'tier': {
      return check.tier === selector.value;
    }
    default: {
      return check.groups.includes(selector.value);
    }
  }
}

/** Every name that is a selector, before it is sorted. */
const GROUP_NAMES = new Set(KINDS.section)
  .union(new Set(KINDS.tag))
  .union(new Set(KINDS.target))
  .union(new Set(KINDS.tier))
  .union(CHECK_GROUPS)
  .union(new Set(Object.keys(ALIASES)));
/**
 * Every name that selects checks: the sections, tags, targets, tiers, controls,
 * sources and old topic groups, and the aliases of old names. A name may also be
 * written with its kind, such as `tag:seo`.
 */
export const GROUPS: readonly string[] = [...GROUP_NAMES].toSorted(
  (a, b) => Number(a > b) - Number(a < b),
);

/** The `plumbline:` prefix of a rule set id. */
const PLUMBLINE_PREFIX = /^plumbline:/u;

/** One or more whitespace characters, where a search query splits into words. */
const WHITESPACE_RUN = /\s+/u;

/**
 * The first value of a query parameter.
 *
 * @param value - what Next handed over for the parameter
 * @returns the first value, trimmed, or the empty string
 */
function first(value: string | readonly string[] | undefined): string {
  return (
    (typeof value === 'string' || value === undefined ? value : value[0]) ?? ''
  ).trim();
}

/**
 * Whether a rule passes the text and tier of a view. Text is compared
 * without case and accents, and every word of the query must appear.
 *
 * @param check - the rule
 * @param view - the view's filter
 * @returns whether the rule is shown
 */
function passes(check: Check, view: View): boolean {
  if (view.tier && check.tier !== view.tier) {
    return false;
  }
  if (view.q === '') {
    return true;
  }
  const hay = intl.foldText(
    `${check.id} ${check.name} ${check.description} ${check.tags.join(' ')}`,
  );
  return intl
    .foldText(view.q)
    .split(WHITESPACE_RUN)
    .every((word) => hay.includes(word));
}

/**
 * Looks checks up in the catalogue and works out which are on. A domain
 * stores the check ids it chose, or null for every check, and this turns
 * that into the checks that actually run.
 */
export class CheckCatalogue {
  /**
   * The check with an id.
   *
   * @param id - the check's id
   * @returns the check, or undefined
   */
  public findCheck(id: string): Check | undefined {
    return BY_ID.get(id);
  }

  /**
   * Whether an id names a check.
   *
   * @param id - the id to test
   * @returns whether it is one
   */
  public isCheckId(id: string): boolean {
    return BY_ID.has(id);
  }

  /**
   * Whether a name selects checks: a selector with or without its kind, or
   * an old group name.
   *
   * @param name - the name to test
   * @returns whether it selects any
   */
  public isGroup(name: string): boolean {
    return selectorsOf(name) !== undefined;
  }

  /**
   * The checks a name selects.
   *
   * @param group - a selector or group name
   * @returns the checks it picks; an unknown name picks none
   */
  public checksInGroup(group: string): readonly Check[] {
    const selectors = selectorsOf(group) ?? [];
    return CHECKS.filter((check) =>
      selectors.some((selector) => picks(selector, check)),
    );
  }

  /**
   * The ids of the checks a domain runs: the ones chosen for it, or every check
   * when none were chosen (`null`). Ids of checks that no longer exist are left
   * out, so a check removed from the hints package simply stops running.
   *
   * @param chosen - the stored choice, or null for every check
   * @returns the ids of the checks that run
   */
  public enabledChecks(chosen: readonly string[] | null): string[] {
    return chosen === null
      ? CHECKS.map((check) => check.id)
      : chosen.filter((id) => this.isCheckId(id));
  }

  /**
   * The checks to store for a domain once some are switched on and some off,
   * starting from the ones it runs now. Null means "every check" (so a check
   * added later runs too), which is what is stored whenever the result is every
   * check there is.
   *
   * @param current - the stored choice now, or null for every check
   * @param choice - the checks to switch on and off
   * @returns the choice to store
   */
  public applyChoice(
    current: readonly string[] | null,
    choice: Readonly<{
      enable?: readonly string[];
      disable?: readonly string[];
    }>,
  ): string[] | null {
    const on = new Set(this.enabledChecks(current))
      .union(new Set(choice.enable))
      .difference(new Set(choice.disable));
    const ids = CHECKS.map((check) => check.id).filter((id) => on.has(id));
    return ids.length === CHECKS.length ? null : ids;
  }

  /**
   * Expand a list of check ids and group names (`tls`, `owasp`, `section:email`) into check ids,
   * keeping the names that are neither so the caller can refuse them. A name that
   * is both a check and a group counts as the check.
   *
   * @param names - check ids and group names a client sent
   * @returns the ids, and the names that were neither
   */
  public expandSelection(names: readonly string[]): Selection {
    const ids = names.flatMap((name) => {
      if (this.isCheckId(name)) {
        return [name];
      }
      return this.isGroup(name)
        ? this.checksInGroup(name).map((check) => check.id)
        : [];
    });
    return {
      ids: [...new Set(ids)],
      unknown: names.filter(
        (name) => !this.isCheckId(name) && !this.isGroup(name),
      ),
    };
  }

  /**
   * How many checks each section holds.
   *
   * @returns the counts, by section id
   */
  public checksPerSection(): ReadonlyMap<string, number> {
    return new Map(
      Array.from(
        Map.groupBy(CHECKS, (check) => check.section),
        ([section, members]): [string, number] => [section, members.length],
      ),
    );
  }
}

/** Looks up the rule sets, which `model.ts` works out from the catalogue. */
export class RuleSets {
  /**
   * The rule set with a name.
   *
   * @param id - the name, such as `plumbline:recommended`
   * @returns the rule set, or undefined
   */
  public findRuleSet(id: string): RuleSetDefinition | undefined {
    return RULE_SET_DEFS.find((set) => set.id === id);
  }
}

/**
 * Browses the checks by set, area and tag. Every view of the rules pages is
 * a link, so the pages are rendered on the server and need no script; this
 * reads a view from the address and builds the addresses of the others.
 */
export class CheckBrowser {
  readonly #ruleSets = new RuleSets();

  /**
   * Read a view from the address.
   *
   * @param params - the query string as Next hands it over
   * @returns the view; whatever is not known is dropped
   */
  public parseView(params: SearchParams): View {
    const tier = first(params['tier']);
    const matchedTier = TIERS.find((candidate) => candidate === tier);
    const rule = first(params['rule']);
    const open = first(params['open']);
    return {
      q: first(params['q']).slice(0, 80),
      ...(matchedTier === undefined ? {} : { tier: matchedTier }),
      ...(CHECKS.some((check) => check.id === rule) ? { rule } : {}),
      ...(open === 'all' || open === 'none' ? { open } : {}),
    };
  }

  /**
   * The query string of a view with some things changed.
   *
   * @param view - the view
   * @param change - the members to change; `undefined` removes one
   * @returns the query string with its `?`, or empty
   */
  public queryOf(
    view: View,
    change: Partial<Record<keyof View, string | undefined>> = {},
  ): string {
    const merged = {
      q: view.q || undefined,
      tier: view.tier,
      rule: view.rule,
      open: view.open,
      ...change,
    };
    const query = new URLSearchParams(
      Object.entries(merged).flatMap(([key, value]) =>
        value ? [[key, value]] : [],
      ),
    );
    const text = query.toString();
    return text === '' ? '' : `?${text}`;
  }

  /**
   * The address of a rule set's page: `plumbline:seo/advanced` is
   * `/checks/sets/seo/advanced`.
   *
   * @param id - the rule set's name
   * @returns the path
   */
  public setPath(id: string): string {
    return `${OVERVIEW_PATH}/sets/${id.replace(PLUMBLINE_PREFIX, '')}`;
  }

  /**
   * The rule set a page address stands for.
   *
   * @param segments - the path segments after `/checks/sets`
   * @returns the rule set's name, or undefined
   */
  public setOfSegments(segments: readonly string[]): string | undefined {
    const id = `plumbline:${segments.map((segment) => decodeURIComponent(segment)).join('/')}`;
    return this.#ruleSets.findRuleSet(id)?.id;
  }

  /**
   * The address of an area's page.
   *
   * @param section - the area's id
   * @returns the path
   */
  public areaPath(section: string): string {
    return `${OVERVIEW_PATH}/areas/${section}`;
  }

  /**
   * The address of a tag's page.
   *
   * @param tag - the tag
   * @returns the path
   */
  public tagPath(tag: string): string {
    return `${OVERVIEW_PATH}/tags/${tag}`;
  }

  /**
   * The rules that pass a view.
   *
   * @param rules - the rules to filter
   * @param view - the view's filter
   * @returns the rules shown, in the order given
   */
  public filterRules(rules: readonly Check[], view: View): readonly Check[] {
    return rules.filter((check) => passes(check, view));
  }

  /**
   * The rules of a rule set.
   *
   * @param id - the rule set's name
   * @returns its rules, in catalogue order
   */
  public rulesOfSet(id: string): readonly Check[] {
    const members = new Set(this.#ruleSets.findRuleSet(id)?.members);
    return CHECKS.filter((check) => members.has(check.id));
  }

  /**
   * The rules of an area.
   *
   * @param section - the area's id
   * @returns its rules
   */
  public rulesOfArea(section: string): readonly Check[] {
    return CHECKS.filter((check) => check.section === section);
  }

  /**
   * The rules that carry a tag.
   *
   * @param tag - the tag
   * @returns the rules
   */
  public rulesOfTag(tag: string): readonly Check[] {
    return CHECKS.filter((check) => check.tags.includes(tag));
  }

  /**
   * Group rules by area.
   *
   * @param rules - the rules
   * @returns the areas in report order, each with its rules; areas with none are left out
   */
  public byArea(
    rules: readonly Check[],
  ): readonly { section: Section; rules: readonly Check[] }[] {
    return SECTIONS.map((section) => ({
      section,
      rules: rules.filter((check) => check.section === section.id),
    })).filter((entry) => entry.rules.length > 0);
  }

  /**
   * Group rules by subsection.
   *
   * @param rules - the rules
   * @returns the subsections sorted by name, each with its rules
   */
  public bySubsection(
    rules: readonly Check[],
  ): readonly { subsection: string; rules: readonly Check[] }[] {
    const names = [
      ...new Set(rules.map((check) => check.subsection || 'other')),
    ].toSorted((a, b) => Number(a > b) - Number(a < b));
    return names.map((subsection) => ({
      subsection,
      rules: rules.filter(
        (check) => (check.subsection || 'other') === subsection,
      ),
    }));
  }

  /**
   * Count rules by tier.
   *
   * @param rules - the rules
   * @returns how many of each tier
   */
  public tierCounts(rules: readonly Check[]): Readonly<Record<Tier, number>> {
    return {
      recommended: rules.filter((c) => c.tier === 'recommended').length,
      advanced: rules.filter((c) => c.tier === 'advanced').length,
      experimental: rules.filter((c) => c.tier === 'experimental').length,
    };
  }

  /**
   * The tags of a rule other than the one its area already is.
   *
   * @param check - the rule
   * @returns the topic tags
   */
  public topicTags(check: Check): readonly string[] {
    return check.tags.filter((tag) => tag !== check.section);
  }

  /**
   * The selectors that reach a rule: its area, its tags, its target and
   * its control.
   *
   * @param check - the rule
   * @returns the selectors, each with its kind
   */
  public selectorsFor(check: Check): string[] {
    return [
      `section:${check.section}`,
      ...check.tags.map((tag) => `tag:${tag}`),
      `target:${check.target}`,
      `control:${check.control}`,
    ];
  }

  /**
   * The month a rule was added, in words.
   *
   * @param month - the month as `YYYY-MM`
   * @returns the month as "June 2026", or the input when it is not a month
   */
  public formatMonth(month: string): string {
    const [year, number] = month.split('-').map(Number);
    if (!year || !number) {
      return month;
    }
    return new Intl.DateTimeFormat('en', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, number - 1, 1)));
  }

  /**
   * The lines of `plumbline.yaml` that turn a rule set on.
   *
   * @param id - the rule set's name
   * @returns the YAML
   */
  public yamlFor(id: string): string {
    return id === 'plumbline:recommended' || id === 'plumbline:all'
      ? `extends: ${id}`
      : `extends:\n  - plumbline:recommended\n  - ${id}`;
  }
}
