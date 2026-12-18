// Spheres Wiki domain entry types composing @spheres-wiki/core + @spheres-wiki/pf1e + @spheres-wiki/spheres.
import type { CoreBookMeta } from "@spheres-wiki/core/contracts/entryPlugin";
import type {
  Pf1eArchetypeEntry,
  Pf1eArchetypeFeatureEntry,
  Pf1eClassEntry,
  Pf1eClassFeatureEntry,
  Pf1eClassTraitEntry,
  Pf1eFeatEntry,
  Pf1eMagicItemEntry,
} from "@spheres-wiki/pf1e/types";
import type {
  EntryRef,
  BoonEntry as SpheresBoonEntry,
  DrawbackEntry as SpheresDrawbackEntry,
  TraditionEntry as SpheresTraditionEntry,
  TraditionPredicate,
} from "@spheres-wiki/spheres/castingTraditions/types";

export type { EntryRef, TraditionPredicate };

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

export type DrawbackEntry = WithPowerEdition<SpheresDrawbackEntry>;
export type BoonEntry = WithPowerEdition<SpheresBoonEntry>;
export type TraditionEntry = WithPowerEdition<SpheresTraditionEntry>;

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
