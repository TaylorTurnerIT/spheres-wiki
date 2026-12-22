// Shared Pathfinder 1e entry types for @spheres-wiki/pf1e.
// Free of Spheres-specific edition enums or sphere/talent concepts.
import type { CoreBaseEntry } from "@spheres-wiki/core/contracts/entryPlugin";
import type { AstroComponentFactory } from "astro/runtime/server/index.js";

/** Rendered Astro component returned by `render(entry)` or `renderEmbeddedBody`, or `null` when absent. */
export type Pf1eContentComponent = AstroComponentFactory | null;

type Pf1eBaseEntry = Omit<CoreBaseEntry, "tags"> & {
  tags: string[];
};

export type ClassTableData = {
  /** Column headers for class-specific (non-standard) columns */
  extraHeaders: string[];
  /** Source "Special" column text per level (1-20), for dynamic table rendering */
  specialSource: Record<number, string>;
  /** Extra column values per level (1-20); each value array aligns with extraHeaders */
  extraRowData: Record<number, string[]>;
  /** Optional custom save column headers (e.g. variable Good/Poor saves on prestige classes) */
  customSaveHeaders?: string[];
  /** Optional custom save cell values per level aligned with customSaveHeaders */
  customSaveRows?: Record<number, string[]>;
};

export type Pf1eClassEntry = Pf1eBaseEntry & {
  type: "class";
  system: string;
  subtitle?: string;
  description?: string;
  hitDie?: number;
  alignment?: string;
  startingWealth?: string;
  skillRanks?: number;
  classSkills?: string[];
  babProgression?: "full" | "3/4" | "half";
  fortSaveProgression?: "good" | "poor";
  refSaveProgression?: "good" | "poor";
  willSaveProgression?: "good" | "poor";
  /** Parsed class progression table data (may be a JSON string in frontmatter) */
  classTable?: ClassTableData | string;
  casterTier?: "high" | "mid" | "low" | "none";
  /** Maximum class level (defaults to 20; 5 or 10 for prestige classes; 0 for conversion-only PrCs) */
  maxLevel?: number;
  /** True for prestige classes (uses PF1e prestige save progression formulas) */
  isPrestige?: boolean;
};

export type Pf1eClassFeatureEntry = Pf1eBaseEntry & {
  type: "class-feature";
  system: string;
  className: string;
  canonicalClassName?: string;
  level: number | number[];
  isTraitContainer?: boolean;
};

export type Pf1eClassTraitEntry = Pf1eBaseEntry & {
  type: "class-trait";
  system: string;
  className: string;
  canonicalClassName?: string;
  featureId: string;
  canonicalFeatureId?: string;
  requires?: string;
};

export type Pf1eArchetypeEntry = Pf1eBaseEntry & {
  type: "archetype";
  system: string;
  className: string;
  canonicalClassName?: string;
  spheres?: string[];
  compatibleWith?: string[];
  associatedTraits?: string[];
  associatedFeats?: string[];
};

export type Pf1eArchetypeFeatureEntry = Pf1eBaseEntry & {
  type: "archetype-feature";
  system: string;
  archetypeId: string;
  canonicalArchetypeId?: string;
  level: number | number[];
  replaces?: string[];
  canonicalReplaces?: string[];
  alters?: string[];
  canonicalAlters?: string[];
  mutuallyExclusive?: boolean;
  nonExclusiveTargets?: string[];
  canonicalNonExclusiveTargets?: string[];
  classOverrides?: Record<string, string>;
  isAlternateClassFeature?: boolean;
};

export type Pf1eFeatEntry = Pf1eBaseEntry & {
  type: "feat";
  system: string;
  sphere?: string;
  canonicalSphere?: string;
  category?: string;
  dualSphere?: string;
  canonicalDualSphere?: string;
  summary?: string;
  hasPrerequisites?: boolean;
};

export type Pf1eMagicItemEntry = Pf1eBaseEntry & {
  type: "magic-item";
  system: string;
  category: string;
  slot?: string;
  /** Display text, e.g. "4,000 gp", "+2 bonus", or "Artifact". */
  price?: string;
  /** Price in gp for sorting. Absent when the price is not one number. */
  priceValue?: number;
  casterLevel?: string;
  aura?: string;
  weight?: string;
  scaling?: string;
  summary?: string;
  /** Id of the rules article that lists this item. */
  sourceArticle?: string;
};
