// src/lib/types.ts

export type PowerEdition = "polished" | "ultimate" | "original";

export type BookMeta = {
  slug: string;
  title: string;
  publisher: string;
  publishedDate: string;
  system?: "power" | "might" | "guile" | "champions";
  price?: string;
  buyUrl?: string;
  coverImage?: string;
  oglNotice?: string;
  staged?: boolean;
  edition?: PowerEdition;
};

export type TalentCategory = {
  label: string;
  tiers?: Array<"base" | "basic" | "advanced" | "feat">;
  tags?: string[];
  excludeTags?: string[];
};

export type SectionDefinition = {
  label: string;
  categories?: TalentCategory[];
};

export type AbilityScore = "str" | "dex" | "con" | "int" | "wis" | "cha";

export type EntryRef = {
  id: string;
  label?: string;
  kind?: "drawback" | "sphere-drawback" | "boon" | "feat" | "talent";
  count?: number;
  option?: string;
  sphere?: string;
  sourceBook?: string;
};

export type TraditionPredicate =
  | { drawback: string }
  | { boon: string }
  | { choice: string }
  | { not: TraditionPredicate }
  | { all: TraditionPredicate[] }
  | { any: TraditionPredicate[] };

export type TraditionRule =
  | {
      op: "allow-cam";
      ability: AbilityScore;
      mode: "always" | "if-higher-than-base";
      when?: TraditionPredicate;
    }
  | {
      op: "set-cam";
      abilities: AbilityScore[];
      mode: "fixed" | "choose-one" | "highest";
      when?: TraditionPredicate;
    }
  | { op: "add-drawback-value"; value: number; when?: TraditionPredicate }
  | {
      op: "add-bonus-spell-points";
      formula: string;
      when?: TraditionPredicate;
    }
  | {
      op: "grant-talent";
      sphere?: string;
      talent?: string;
      selector?: string;
      when?: TraditionPredicate;
    }
  | {
      op: "grant-feat";
      feat?: string;
      selector?: string;
      when?: TraditionPredicate;
    }
  | { op: "require-choice"; choice: string; when?: TraditionPredicate }
  | { op: "export-note"; text: string; when?: TraditionPredicate };

export type TraditionChoiceOption = {
  id: string;
  label: string;
  grants?: EntryRef[];
  addsDrawbackValue?: number;
  requires?: TraditionPredicate;
};

export type TraditionChoice = {
  id: string;
  label: string;
  selector?: "drawback" | "sphere-drawback" | "boon" | "feat" | "talent";
  min?: number;
  max?: number;
  options: TraditionChoiceOption[];
};

export type RepeatRule = {
  min?: number;
  max?: number;
  valueMode?: "flat" | "per-selection" | "scaling";
};

type BaseEntry = {
  id: string;
  canonicalId?: string;
  name: string;
  sourceBook: string;
  edition?: PowerEdition;
  tags: string[];
  modifies?: string;
};

export type DrawbackEntry = BaseEntry & {
  type: "drawback";
  system: string;
  drawbackKind: "general" | "sphere" | "dual-sphere";
  drawbackValue: number;
  sphere?: string;
  canonicalSphere?: string;
  spheres?: string[];
  grants?: EntryRef[];
  buyoff?: "talent" | "feat" | "none" | "custom";
  repeat?: RepeatRule;
  choices?: TraditionChoice[];
  requires?: TraditionPredicate;
  incompatible?: string[];
  rules?: TraditionRule[];
};

export type BoonEntry = BaseEntry & {
  type: "boon";
  system: string;
  boonCost: number;
  repeat?: RepeatRule;
  choices?: TraditionChoice[];
  requires?: TraditionPredicate;
  incompatible?: string[];
  rules?: TraditionRule[];
};

export type TraditionEntry = BaseEntry & {
  type: "tradition";
  system: string;
  traditionKind: "standard" | "custom" | "card" | "variant";
  magicType?: "arcane" | "divine" | "psychic" | "other" | "none" | "custom";
  cam: {
    mode: "fixed" | "choose-one" | "highest";
    abilities: AbilityScore[];
  };
  drawbacks: EntryRef[];
  sphereDrawbacks?: EntryRef[];
  boons: EntryRef[];
  choices?: TraditionChoice[];
  choiceSelections?: Record<string, string[]>;
  classes?: string[];
  parentTradition?: string;
  notes?: string[];
  rules?: TraditionRule[];
};

export type SphereEntry = BaseEntry & {
  type: "sphere";
  system: string;
  icon: string;
  categoryDefinitions?: TalentCategory[];
  sectionDefinitions?: SectionDefinition[];
};

export type TalentEntry = BaseEntry & {
  type: "talent";
  sphere: string;
  canonicalSphere?: string;
  dualSphere?: string;
  canonicalDualSphere?: string;
  system: string;
  tier: "base" | "basic" | "advanced";
  hasPrerequisites?: boolean;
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

export type ClassEntry = BaseEntry & {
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

export type ClassFeatureEntry = BaseEntry & {
  type: "class-feature";
  system: string;
  className: string;
  level: number | number[];
  isTraitContainer?: boolean;
};

export type ClassTraitEntry = BaseEntry & {
  type: "class-trait";
  system: string;
  className: string;
  canonicalClassName?: string;
  featureId: string;
  canonicalFeatureId?: string;
  requires?: string;
};

export type ArticleEntry = BaseEntry & {
  type: "article";
  system?: string;
};

export type ArchetypeEntry = BaseEntry & {
  type: "archetype";
  system: string;
  className: string;
  canonicalClassName?: string;
  spheres?: string[];
  compatibleWith?: string[];
};

export type ArchetypeFeatureEntry = BaseEntry & {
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

export type TagEntry = {
  type: "tag";
  id: string;
  label: string;
  priority: number;
  description: string;
  sourceBook: string;
  featCategory?: boolean;
  system?: string;
  sphere?: string;
  hidden?: boolean;
};

export type FeatEntry = BaseEntry & {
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

export type MagicItemEntry = BaseEntry & {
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

export type AnyEntry =
  | SphereEntry
  | TalentEntry
  | FeatEntry
  | ClassEntry
  | ClassFeatureEntry
  | ClassTraitEntry
  | ArticleEntry
  | ArchetypeEntry
  | ArchetypeFeatureEntry
  | DrawbackEntry
  | BoonEntry
  | TraditionEntry
  | MagicItemEntry;

/** Key used by a typed map: "system:id" (the map supplies the type). */
export type EntryKey = string;

export type ResolvedMaps = {
  sphereMap: Map<EntryKey, SphereEntry>;
  talentMap: Map<EntryKey, TalentEntry>;
  featMap: Map<EntryKey, FeatEntry>;
  classMap: Map<EntryKey, ClassEntry>;
  classFeatureMap: Map<EntryKey, ClassFeatureEntry>;
  classTraitMap: Map<EntryKey, ClassTraitEntry>;
  articleMap: Map<EntryKey, ArticleEntry>;
  archetypeMap: Map<EntryKey, ArchetypeEntry>;
  archetypeFeatureMap: Map<EntryKey, ArchetypeFeatureEntry>;
  drawbackMap: Map<EntryKey, DrawbackEntry>;
  boonMap: Map<EntryKey, BoonEntry>;
  traditionMap: Map<EntryKey, TraditionEntry>;
  magicItemMap: Map<EntryKey, MagicItemEntry>;
  /** Keyed by "type:system:id" so source provenance cannot collide. */
  entrySourceBook: Map<string, string>;
  /** Patch books are retained separately from the resolved entry's source. */
  entryPatchSourceBooks: Map<string, string[]>;
  bookMetaMap: Map<string, BookMeta>;
  tagMap: Map<string, TagEntry>;
};
