// Shared Pathfinder 1e entry interfaces for @spheres-wiki/pf1e.
// Free of Spheres-specific fields (such as `PowerEdition` or `casterTier`).

export interface Pf1eClassEntry {
  id: string;
  canonicalId?: string;
  name: string;
  system: string;
  sourceBook: string;
  tags: string[];
  subtitle?: string;
  description?: string;
  alignment?: string;
  hitDie?: number;
  startingWealth?: string;
  classSkills?: string[];
  skillRanks?: number;
  babProgression?: string;
  fortSaveProgression?: string;
  refSaveProgression?: string;
  willSaveProgression?: string;
  classTable?: unknown;
  maxLevel?: number;
  isPrestige?: boolean;
}

export interface Pf1eClassFeatureEntry {
  id: string;
  name: string;
  level: number | number[];
}

export interface Pf1eMagicItemEntry {
  id: string;
  name: string;
  category: string;
  price?: string;
}
