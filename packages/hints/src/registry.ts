import { GROUPS } from './core/groups.js';
import type { Group } from './core/groups.js';
import type { IHintConstructor } from 'hint';
import type { HintDefinition } from './core/define-hint.js';

/** The lookups built from the hint definitions. */
export interface Registry {
  /** The shape webhint expects from a package with several hints. */
  hints: Record<string, IHintConstructor>;
  /** Hint ids that belong to each group. */
  byGroup: Record<Group, string[]>;
}

/** Collects hint definitions from every set into one lookup. */
export function buildRegistry(
  definitions: readonly HintDefinition[],
): Registry {
  const ids = definitions.map((definition) => definition.id);
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
  if (duplicate !== undefined) {
    throw new Error(`Duplicate hint id: ${duplicate}`);
  }
  const byGroup = Object.fromEntries(
    GROUPS.map((group) => [
      group,
      definitions.flatMap((definition) =>
        definition.groups.includes(group) ? [definition.id] : [],
      ),
    ]),
  );
  // The entries are built from GROUPS, so every Group key is present.
  if (!hasEveryGroup(byGroup)) {
    throw new Error('The registry does not cover every group.');
  }
  return {
    hints: Object.fromEntries(
      definitions.map((definition) => [definition.id, definition.ctor]),
    ),
    byGroup,
  };
}

/** True when the record has a key for every group, so it is a full Record<Group, T>. */
function hasEveryGroup<T>(
  record: Readonly<Record<string, T>>,
): record is Record<Group, T> {
  return GROUPS.every((group) => Object.hasOwn(record, group));
}
