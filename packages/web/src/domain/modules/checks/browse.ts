/**
 * @packageDocumentation
 *
 * What the rules pages need to know to show one view of the catalogue: the
 * rules of a set, an area or a tag, the filter in the address (`?q=` for text,
 * `?tier=`), which rule row is open (`?rule=`) and whether the areas of a long
 * list are folded (`?open=all|none`), and the address of the same view with
 * one thing changed. Every view is a link, so the pages are rendered on the
 * server and need no script.
 */

import { intl } from '@/utils/intl';
import { CHECKS, SECTIONS, TIERS } from './catalogue';
import { RuleSets } from './sets';
import type { Check, Section, Tier } from './catalogue';

const ruleSets = new RuleSets();

/** The `plumbline:` prefix of a rule set id. */
const PLUMBLINE_PREFIX = /^plumbline:/u;

/** One or more whitespace characters, where a search query splits into words. */
const WHITESPACE_RUN = /\s+/u;

/** A query string as Next hands it over. */
export type SearchParams = Readonly<
  Record<string, string | readonly string[] | undefined>
>;

/** The view of a list of rules, as the address says. */
export interface View {
  /** Text the id, name, description or tags must contain. */
  readonly q: string;
  readonly tier?: Tier;
  /** The rule whose row is open. */
  readonly rule?: string;
  /** Whether every area of a long list is open or folded; undefined leaves it to the list. */
  readonly open?: 'all' | 'none';
}

/** The first value of a parameter. */
function first(value: string | readonly string[] | undefined): string {
  return (
    (typeof value === 'string' || value === undefined ? value : value[0]) ?? ''
  ).trim();
}

/** The address of the overview. */
export const OVERVIEW_PATH = '/checks';

/** Whether a rule passes the text and tier of a view. */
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

/** Browses the checks by set, area and tag. */
export class CheckBrowser {
  /** Reads a view from the address; what is not known is dropped. */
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

  /** The query string of a view with some things changed (`undefined` removes one), with its `?`, or empty. */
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

  /** The address of a rule set's page: `plumbline:seo/advanced` is `/checks/sets/seo/advanced`. */
  public setPath(id: string): string {
    return `${OVERVIEW_PATH}/sets/${id.replace(PLUMBLINE_PREFIX, '')}`;
  }

  /** The rule set a page address stands for, or undefined. */
  public setOfSegments(segments: readonly string[]): string | undefined {
    const id = `plumbline:${segments.map((segment) => decodeURIComponent(segment)).join('/')}`;
    return ruleSets.findRuleSet(id)?.id;
  }

  /** The address of an area's page. */
  public areaPath(section: string): string {
    return `${OVERVIEW_PATH}/areas/${section}`;
  }

  /** The address of a tag's page. */
  public tagPath(tag: string): string {
    return `${OVERVIEW_PATH}/tags/${tag}`;
  }

  /** The rules that pass a view, in the order given. */
  public filterRules(rules: readonly Check[], view: View): readonly Check[] {
    return rules.filter((check) => passes(check, view));
  }

  /** The rules of a rule set, in catalogue order. */
  public rulesOfSet(id: string): readonly Check[] {
    const members = new Set(ruleSets.findRuleSet(id)?.members);
    return CHECKS.filter((check) => members.has(check.id));
  }

  /** The rules of an area. */
  public rulesOfArea(section: string): readonly Check[] {
    return CHECKS.filter((check) => check.section === section);
  }

  /** The rules that carry a tag. */
  public rulesOfTag(tag: string): readonly Check[] {
    return CHECKS.filter((check) => check.tags.includes(tag));
  }

  /** Rules grouped by area, in report order; areas with no rule are left out. */
  public byArea(
    rules: readonly Check[],
  ): readonly { section: Section; rules: readonly Check[] }[] {
    return SECTIONS.map((section) => ({
      section,
      rules: rules.filter((check) => check.section === section.id),
    })).filter((entry) => entry.rules.length > 0);
  }

  /** Rules grouped by subsection, sorted by name. */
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

  /** How many rules of each tier. */
  public tierCounts(rules: readonly Check[]): Readonly<Record<Tier, number>> {
    return {
      recommended: rules.filter((c) => c.tier === 'recommended').length,
      advanced: rules.filter((c) => c.tier === 'advanced').length,
      experimental: rules.filter((c) => c.tier === 'experimental').length,
    };
  }

  /** A tag a rule carries other than the one its area already is. */
  public topicTags(check: Check): readonly string[] {
    return check.tags.filter((tag) => tag !== check.section);
  }

  /** The selectors that reach a rule: its area, its tags, its target and its control. */
  public selectorsFor(check: Check): string[] {
    return [
      `section:${check.section}`,
      ...check.tags.map((tag) => `tag:${tag}`),
      `target:${check.target}`,
      `control:${check.control}`,
    ];
  }

  /** The month a rule was added, as "June 2026". */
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

  /** The lines of `plumbline.yaml` that turn a rule set on. */
  public yamlFor(id: string): string {
    return id === 'plumbline:recommended' || id === 'plumbline:all'
      ? `extends: ${id}`
      : `extends:\n  - plumbline:recommended\n  - ${id}`;
  }
}
