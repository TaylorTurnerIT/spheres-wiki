// Spheres Wiki domain entry types composing @spheres-wiki/core + @spheres-wiki/pf1e.
import type { CoreBookMeta } from "@spheres-wiki/core/contracts/entryPlugin";
import type {
  Pf1eArchetypeEntry,
  Pf1eArchetypeFeatureEntry,
  Pf1eClassEntry,
  Pf1eClassFeatureEntry,
  Pf1eClassTraitEntry,
  Pf1eFeatEntry,
  Pf1eMagicItemEntry,
} from "@/pf1e/types";

export type PowerEdition = "polished" | "ultimate" | "original";

type WithPowerEdition<T> = Omit<T, "edition"> & {
  edition?: PowerEdition;
};

export type BookMeta = CoreBookMeta & {
  system?: "power" | "might" | "guile" | "champions";
  edition?: PowerEdition;
};

type TalentCategory = {
  label: string;
  tiers?: Array<"base" | "basic" | "advanced" | "feat">;
  tags?: string[];
  excludeTags?: string[];
};

type SectionDefinition = {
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

type RepeatRule = {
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
  summary?: string;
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

export type ClassEntry = WithPowerEdition<Pf1eClassEntry>;
export type ClassFeatureEntry = WithPowerEdition<Pf1eClassFeatureEntry>;
export type ClassTraitEntry = WithPowerEdition<Pf1eClassTraitEntry>;
export type ArchetypeEntry = WithPowerEdition<Pf1eArchetypeEntry>;
export type ArchetypeFeatureEntry = WithPowerEdition<Pf1eArchetypeFeatureEntry>;
export type FeatEntry = WithPowerEdition<Pf1eFeatEntry>;
export type MagicItemEntry = WithPowerEdition<Pf1eMagicItemEntry>;

export type ArticleEntry = BaseEntry & {
  type: "article";
  system?: string;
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
