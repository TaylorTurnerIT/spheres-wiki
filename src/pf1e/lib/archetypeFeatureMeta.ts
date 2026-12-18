import { levelLabel } from "@spheres-wiki/core/lib/levelLabel";
import { systemIdKey } from "@spheres-wiki/core/lib/systemKey";
import { classOverrideLabel } from "@/pf1e/lib/archetypeSwap";
import { classFeatureDetailPath } from "@/pf1e/lib/classAttachments";
import type {
  Pf1eArchetypeFeatureEntry as ArchetypeFeatureEntry,
  Pf1eClassEntry as ClassEntry,
  Pf1eClassFeatureEntry as ClassFeatureEntry,
} from "@/pf1e/types";

const ABILITY_TYPE_SUFFIX_RE = /-(?:ex|su|sp)$/;

const LOWERCASE_WORDS = new Set([
  "a",
  "an",
  "and",
  "at",
  "by",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

const TOKEN_DISPLAY_VALUES: Record<string, string> = {
  full: "Full",
  half: "Half",
  good: "Good",
  poor: "Poor",
};

const OVERRIDE_FORMATTERS: Record<string, (value: string) => string> = {
  hitDie: (value) => `d${value.replace(/^d/i, "")}`,
  skillRanks: (value) =>
    /int/i.test(value) ? value : `${value} + Int modifier`,
};

interface BaseFeatureTarget {
  id: string;
  name: string;
}

export interface ClassFeatureLookup {
  exact: Map<string, BaseFeatureTarget>;
  stripped: Map<string, BaseFeatureTarget>;
}

const EMPTY_LOOKUP: ClassFeatureLookup = {
  exact: new Map(),
  stripped: new Map(),
};

/** Build per-class exact and ability-suffix-stripped lookup maps for base class features. */
export function buildClassFeatureLookups(
  features: Iterable<ClassFeatureEntry>,
): Map<string, ClassFeatureLookup> {
  const byClass = new Map<string, ClassFeatureLookup>();
  for (const feature of features) {
    const key = systemIdKey(feature.system, feature.className);
    let lookup = byClass.get(key);
    if (!lookup) {
      lookup = { exact: new Map(), stripped: new Map() };
      byClass.set(key, lookup);
    }
    const target: BaseFeatureTarget = { id: feature.id, name: feature.name };
    lookup.exact.set(feature.id, target);
    if (feature.canonicalId && !lookup.exact.has(feature.canonicalId)) {
      lookup.exact.set(feature.canonicalId, target);
    }
    const strippedId = feature.id.replace(ABILITY_TYPE_SUFFIX_RE, "");
    if (!lookup.stripped.has(strippedId)) {
      lookup.stripped.set(strippedId, target);
    }
    if (feature.canonicalId) {
      const strippedCanonical = feature.canonicalId.replace(
        ABILITY_TYPE_SUFFIX_RE,
        "",
      );
      if (!lookup.stripped.has(strippedCanonical)) {
        lookup.stripped.set(strippedCanonical, target);
      }
    }
  }
  return byClass;
}

/** Retrieve the base-feature lookup for a class, or an empty lookup when none exist (e.g. PF1e). */
export function lookupForClass(
  byClass: ReadonlyMap<string, ClassFeatureLookup>,
  cls: Pick<ClassEntry, "system" | "id">,
): ClassFeatureLookup {
  return byClass.get(systemIdKey(cls.system, cls.id)) ?? EMPTY_LOOKUP;
}

function fallbackBaseFeatureName(
  id: string,
  cls: Pick<ClassEntry, "id" | "canonicalId">,
): string {
  const classPrefix = `${cls.canonicalId ?? cls.id}-`;
  const withoutPrefix = id.startsWith(classPrefix)
    ? id.slice(classPrefix.length)
    : id.replace(/^pf1e-/, "");
  const clean = withoutPrefix
    .replace(ABILITY_TYPE_SUFFIX_RE, "")
    .replace(/-/g, " ");
  return clean
    .split(" ")
    .map((word, idx) =>
      idx > 0 && LOWERCASE_WORDS.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
}

function matchBaseFeature(
  id: string,
  lookup: ClassFeatureLookup,
): BaseFeatureTarget | undefined {
  return (
    lookup.exact.get(id) ??
    lookup.stripped.get(id.replace(ABILITY_TYPE_SUFFIX_RE, ""))
  );
}

/** Format a base class feature ID as a display label, matching real class features first. */
export function formatBaseFeatureName(
  id: string,
  cls: Pick<ClassEntry, "id" | "canonicalId">,
  lookup: ClassFeatureLookup,
): string {
  return matchBaseFeature(id, lookup)?.name ?? fallbackBaseFeatureName(id, cls);
}

function formatOverrideDisplay(key: string, value: string): string {
  const formatter = OVERRIDE_FORMATTERS[key];
  return formatter ? formatter(value) : (TOKEN_DISPLAY_VALUES[value] ?? value);
}

function formatOverridesMetadata(
  overrides: Record<string, string> | undefined,
): string {
  return Object.entries(overrides ?? {})
    .map(([key, value]) => {
      const label = classOverrideLabel(key);
      return `${label.charAt(0).toUpperCase() + label.slice(1)}: ${formatOverrideDisplay(key, value)}`;
    })
    .join("; ");
}

function stackabilityMetadata(
  feature: Pick<
    ArchetypeFeatureEntry,
    "nonExclusiveTargets" | "mutuallyExclusive"
  >,
  cls: Pick<ClassEntry, "id" | "canonicalId">,
  lookup: ClassFeatureLookup,
): string | undefined {
  if (feature.nonExclusiveTargets?.length) {
    const targets = feature.nonExclusiveTargets
      .map((id) => formatBaseFeatureName(id, cls, lookup))
      .join(", ");
    return `Stackable for ${targets}`;
  }
  if (feature.mutuallyExclusive === false) {
    return "May combine with other archetypes affecting the same feature";
  }
  return undefined;
}

/**
 * Build structured display metadata for an archetype feature card or detail page.
 * Detail pages pass `includeReplacesAlters: false` and render `Replaces`/`Alters`
 * via `buildArchetypeFeatureEntryLists` so base class features stay clickable.
 */
export function buildArchetypeFeatureMetadata(
  feature: Pick<
    ArchetypeFeatureEntry,
    | "level"
    | "replaces"
    | "alters"
    | "classOverrides"
    | "nonExclusiveTargets"
    | "mutuallyExclusive"
  >,
  cls: Pick<ClassEntry, "id" | "canonicalId" | "name">,
  lookup: ClassFeatureLookup,
  options: {
    includeReplacesAlters?: boolean;
    includeClass?: boolean;
    archetypeLabel?: string;
  } = {},
): Record<string, string> {
  const {
    includeReplacesAlters = true,
    includeClass = false,
    archetypeLabel,
  } = options;
  const overrides = formatOverridesMetadata(feature.classOverrides);
  const stacking = stackabilityMetadata(feature, cls, lookup);
  return {
    ...(includeClass ? { Class: cls.name } : {}),
    ...(archetypeLabel ? { Archetype: archetypeLabel } : {}),
    Level: levelLabel(feature.level),
    ...(includeReplacesAlters && feature.replaces?.length
      ? {
          Replaces: feature.replaces
            .map((id) => formatBaseFeatureName(id, cls, lookup))
            .join(", "),
        }
      : {}),
    ...(includeReplacesAlters && feature.alters?.length
      ? {
          Alters: feature.alters
            .map((id) => formatBaseFeatureName(id, cls, lookup))
            .join(", "),
        }
      : {}),
    ...(overrides ? { Overrides: overrides } : {}),
    ...(stacking ? { Stacking: stacking } : {}),
  };
}

/**
 * Build clickable `Replaces` and `Alters` entry lists for an archetype feature
 * detail page, linking Spheres base class features directly to their detail pages.
 */
export function buildArchetypeFeatureEntryLists(
  feature: Pick<ArchetypeFeatureEntry, "replaces" | "alters">,
  cls: Pick<ClassEntry, "system" | "id" | "canonicalId">,
  lookup: ClassFeatureLookup,
  urlFn: (path: string) => string,
): { label: string; items: { name: string; href?: string }[] }[] {
  const resolveList = (ids: readonly string[] | undefined) =>
    (ids ?? []).map((id) => {
      const matched = matchBaseFeature(id, lookup);
      if (matched && cls.system !== "pf1e") {
        return {
          name: matched.name,
          href: urlFn(
            classFeatureDetailPath({
              system: cls.system,
              className: cls.id,
              id: matched.id,
            }),
          ),
        };
      }
      return { name: matched?.name ?? fallbackBaseFeatureName(id, cls) };
    });

  const sections: [string, { name: string; href?: string }[]][] = [
    ["Replaces", resolveList(feature.replaces)],
    ["Alters", resolveList(feature.alters)],
  ];
  return sections
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}
