/**
 * @packageDocumentation
 *
 * What the checks are: the catalogue the hints package generates at build
 * time (`scripts/build-catalogue.mjs`), typed; the rule sets worked out from
 * it; and the small types the browsing pages share. Nothing here does any
 * work beyond building its constants once; the lookups and the browsing are
 * in `service.ts`.
 *
 * The catalogue is generated because the checks' own code only ever runs in
 * the browser and is far too big for the Worker. A check added to the hints
 * package shows up here on the next build with no change.
 */

import { z } from 'zod';
import {
  checks,
  controls,
  displayGroups,
  intro,
  optInNote,
  setDefs,
  profiles,
  sections,
  tags,
} from '../../../../dist/catalogue';

/** How strongly a check is recommended. */
export type Tier = 'recommended' | 'advanced' | 'experimental';

/** The tiers, from the calmest to the most speculative. */
export const TIERS: readonly Tier[] = [
  'recommended',
  'advanced',
  'experimental',
];

/** What a check looks at. */
export type Target = 'web' | 'mail' | 'site';

/** The targets. */
export const TARGETS: readonly Target[] = ['web', 'mail', 'site'];

/** Who can fix what a check finds. */
export type Control = 'deployer' | 'platform' | 'dns' | 'mail';

/** The controls. */
export const CONTROLS: readonly Control[] = [
  'deployer',
  'platform',
  'dns',
  'mail',
];

/*
 * The generated catalogue arrives as plain JSON. Each export below is read
 * through a zod schema, so its type is proven at load rather than asserted.
 */

const TierSchema = z.enum(['recommended', 'advanced', 'experimental']);
const TargetSchema = z.enum(['web', 'mail', 'site']);
const ControlSchema = z.enum(['deployer', 'platform', 'dns', 'mail']);
const SetKindSchema = z.enum(['top', 'section', 'profile']);

/** The schema of a control and its description. */
export const ControlInfoListSchema = z.array(
  z.object({ id: ControlSchema, description: z.string() }),
);

const HowToFixSchema: z.ZodType<HowToFix> = z.object({
  fix: z.string(),
  vercel: z.string().optional(),
  cloudflare: z.string().optional(),
});

const CheckOriginSchema: z.ZodType<CheckOrigin> = z.object({
  source: z.string(),
  title: z.string(),
  url: z.string(),
  docs_url: z.string().optional(),
  summary: z.string(),
});

/** The schema of one check of the catalogue. */
export const CheckListSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    groups: z.array(z.string()),
    section: z.string(),
    section_title: z.string(),
    section_order: z.number(),
    group: z.string(),
    subsection: z.string(),
    tags: z.array(z.string()),
    tier: TierSchema,
    target: TargetSchema,
    control: ControlSchema,
    since: z.number(),
    added: z.string(),
    note: z.string().optional(),
    how_to_fix: HowToFixSchema.optional(),
    reference: z.string().optional(),
    fixer: z.string().optional(),
    origins: z.array(CheckOriginSchema),
  }) satisfies z.ZodType<Check>,
);

const SetInfoBase = z.object({
  id: z.string(),
  kind: SetKindSchema,
  title: z.string(),
  description: z.string(),
  summary: z.string(),
  whenToUse: z.string(),
  section: z.string().optional(),
});

/** The schema of a named set. */
export const SetInfoListSchema = z.array(SetInfoBase);

/** The schema of a profile, a named set listed by hand. */
export const ProfileListSchema = z.array(
  SetInfoBase.extend({
    extends: z.array(z.string()),
    members: z.array(z.string()),
  }),
);

/** What each control means, in a sentence. */
export const CONTROL_INFO: readonly { id: Control; description: string }[] =
  ControlInfoListSchema.parse(controls);

/** How to fix a check on the two platforms the baseline was written for. */
export interface HowToFix {
  /** The fix, in a sentence. */
  readonly fix: string;
  readonly vercel?: string;
  readonly cloudflare?: string;
}

/** An upstream check, test or article a check was taken from. */
export interface CheckOrigin {
  /** The source group, such as `observatory`. */
  readonly source: string;
  readonly title: string;
  /** The code or page of the upstream check. */
  readonly url: string;
  /** A documentation page for it, when there is one. */
  readonly docs_url?: string;
  /** What the upstream check looks at, in a sentence or two. */
  readonly summary: string;
}

/** What the server knows about one check. */
export interface Check {
  /** The check's id, such as `csp-header`. */
  readonly id: string;
  readonly name: string;
  /** One sentence on what the check looks at. */
  readonly description: string;
  /** The sources and topics the check belongs to, such as `owasp` or `tls`. */
  readonly groups: readonly string[];
  /** The report section the check is sorted into, by id and by title. */
  readonly section: string;
  readonly section_title: string;
  /** Where the section comes in a report. */
  readonly section_order: number;
  /** The display group of the section, by id. */
  readonly group: string;
  /** Free-text subsection inside the section. */
  readonly subsection: string;
  /** Goal and audience tags, such as `security` or `store`. */
  readonly tags: readonly string[];
  readonly tier: Tier;
  readonly target: Target;
  readonly control: Control;
  /** The catalogue version in which the check entered its tier. */
  readonly since: number;
  /** The month the check was added, `YYYY-MM`. */
  readonly added: string;
  /** A note on the placement or the tier, when there is one. */
  readonly note?: string;
  /** How to fix it, written for the checks of the recommended tier. */
  readonly how_to_fix?: HowToFix;
  /** Where the rule comes from, when the check links it. */
  readonly reference?: string;
  /** Who usually makes the fix (the web server, the DNS zone, …), from its section. */
  readonly fixer?: string;
  /** The upstream checks it was taken from; empty for one written for plumbline. */
  readonly origins: readonly CheckOrigin[];
}

/** A report section: an area the checks are sorted into. */
export interface Section {
  readonly id: string;
  readonly title: string;
  /** One line on what the section holds. */
  readonly description: string;
  /** Who usually makes the fixes in it. */
  readonly fixer: string;
  /** Where it comes in a report. */
  readonly order: number;
  /** One plain sentence on what the section is about. */
  readonly intro: string;
  /** The display group, by id and title. */
  readonly group: string;
  readonly group_title: string;
  /** Whether `plumbline:recommended` includes the section; an opt-in section is added by name. */
  readonly default_on: boolean;
}

/** A display group: sections shown together, never a selector. */
export interface DisplayGroup {
  readonly id: string;
  readonly title: string;
  readonly sections: readonly string[];
}

/** The kinds of named sets. */
export type SetKind = 'top' | 'section' | 'profile';

/** A named set, with the words the rules pages use for it. */
export interface SetInfo {
  readonly id: string;
  readonly kind: SetKind;
  readonly title: string;
  readonly description: string;
  readonly summary: string;
  readonly whenToUse: string;
  /** The section of a per-section set. */
  readonly section?: string;
}

/** A set of checks that is listed by hand: a profile, the union of other sets. */
export interface Profile extends SetInfo {
  /** The sets it is the union of. */
  readonly extends: readonly string[];
  /** Every check of the profile, sorted. */
  readonly members: readonly string[];
}

/** The top-level and per-section sets; their checks follow from tiers and sections. */

export const SET_INFOS: readonly SetInfo[] = SetInfoListSchema.parse(setDefs);

/** An introduction to rules and rule sets, one paragraph each. */
export const INTRO: readonly string[] = intro;

/** What to know about the sections that are off by default. */
export const OPT_IN_NOTE: string = optInNote;

/** The display groups, in order. */
export const DISPLAY_GROUPS: readonly DisplayGroup[] = displayGroups;

/** The hand-listed sets. */

export const PROFILES: readonly Profile[] = ProfileListSchema.parse(profiles);

/** The closed list of tags. */
export const TAGS: readonly string[] = tags;

/** Every section, in report order. */
export const SECTIONS: readonly Section[] = sections;

/** Every check, sorted by id. */

export const CHECKS: readonly Check[] = CheckListSchema.parse(checks);

/** What a list of check ids and group names stands for. */
export interface Selection {
  /** The check ids, with every group expanded into its checks. */
  readonly ids: readonly string[];
  /** The names that are neither a check nor a group. */
  readonly unknown: readonly string[];
}

/** One rule set and the checks it holds. */
export interface RuleSetDefinition {
  /** The name a configuration file extends, such as `plumbline:recommended`. */
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** One sentence for a newcomer, and when to use the set. */
  readonly summary: string;
  readonly whenToUse: string;
  readonly kind: SetKind;
  /** The section of a per-section set. */
  readonly section?: string;
  /** The sets a profile is the union of. */
  readonly extends?: readonly string[];
  /** The check ids, sorted. */
  readonly members: readonly string[];
}

/** The tiers a set of each level holds. */
const TIERS_OF: Readonly<Record<Tier, readonly Tier[]>> = {
  recommended: ['recommended'],
  advanced: ['recommended', 'advanced'],
  experimental: ['experimental'],
};

/**
 * The ids of the checks of some tiers, in some sections.
 *
 * @param tiers - the tiers to take
 * @param inSections - the sections to take, or undefined for every section
 * @returns the check ids, sorted
 */
function idsOf(
  tiers: readonly Tier[],
  inSections?: ReadonlySet<string>,
): string[] {
  return CHECKS.flatMap((check: Check) =>
    tiers.includes(check.tier) &&
    (inSections === undefined || inSections.has(check.section))
      ? [check.id]
      : [],
  ).toSorted((a, b) => Number(a > b) - Number(a < b));
}

/** The sections the default sets cover. */
const DEFAULT_SECTIONS: ReadonlySet<string> = new Set(
  SECTIONS.flatMap((section) => (section.default_on ? [section.id] : [])),
);

/**
 * The checks a top-level or per-section set holds, from its name.
 *
 * @param set - the set
 * @returns the check ids, sorted
 */
function membersOf(set: SetInfo): string[] {
  if (set.id === 'plumbline:recommended') {
    return idsOf(TIERS_OF.recommended, DEFAULT_SECTIONS);
  }
  if (set.id === 'plumbline:advanced') {
    return idsOf(TIERS_OF.advanced, DEFAULT_SECTIONS);
  }
  if (set.id === 'plumbline:experimental') {
    return idsOf(TIERS_OF.experimental);
  }
  if (set.id === 'plumbline:all') {
    return CHECKS.map((check) => check.id).toSorted(
      (a, b) => Number(a > b) - Number(a < b),
    );
  }
  const name = set.id.slice(set.id.lastIndexOf('/') + 1);
  const tier = TIERS.find((candidate) => candidate === name);
  if (tier === undefined) {
    return [];
  }
  return idsOf(TIERS_OF[tier], new Set(set.section ? [set.section] : []));
}

/** Every rule set: the top-level and per-section ones from the catalogue, then the profiles. */
export const RULE_SET_DEFS: readonly RuleSetDefinition[] = [
  ...SET_INFOS.map((set): RuleSetDefinition => ({
    ...set,
    members: membersOf(set),
  })),
  ...PROFILES.map((profile): RuleSetDefinition => ({
    ...profile,
    members: [...profile.members].toSorted(
      (a, b) => Number(a > b) - Number(a < b),
    ),
  })),
];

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

/** The address of the checks overview. */
export const OVERVIEW_PATH = '/checks';
