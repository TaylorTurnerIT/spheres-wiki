// Public ClassProgressionProvider and additive PF1e registry contracts for
// @spheres-wiki/pf1e. Decouples PF1e class progression tables and item/feat
// registries from Spheres-only concepts so the same toolkit supports Spheres,
// Kineticist (burn/overflow/wild talents), and full PF1e (Vancian spells/day).

export interface Pf1eProgressionTooltip {
  readonly id: string;
  readonly text: string;
}

export interface Pf1eClassProgressionResult {
  readonly headers: readonly string[];
  readonly cellsAtLevel: (level: number) => readonly string[];
  readonly tooltips: readonly Pf1eProgressionTooltip[];
}

export interface Pf1eClassProgressionInput {
  readonly id: string;
  readonly system?: string;
  readonly casterTier?: string;
  readonly maxLevel?: number;
  readonly [key: string]: unknown;
}

export interface ClassProgressionProvider {
  getProgression(cls: Pf1eClassProgressionInput): Pf1eClassProgressionResult;
}

export const EMPTY_PROGRESSION_RESULT: Pf1eClassProgressionResult = {
  headers: [],
  cellsAtLevel: () => [],
  tooltips: [],
};

/** Default provider for non-casting or standard PF1e classes with no extra tracks. */
export const DEFAULT_PF1E_PROGRESSION_PROVIDER: ClassProgressionProvider = {
  getProgression() {
    return EMPTY_PROGRESSION_RESULT;
  },
};

export interface RegistryEntryWithId {
  readonly id: string;
}

/**
 * Merge base PF1e registry items (such as magic item categories or pricing
 * tracks) with site-specific additive extensions, rejecting duplicate IDs.
 */
export function mergeRegistryItems<T extends RegistryEntryWithId>(
  base: readonly T[],
  extensions: readonly T[],
): readonly T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of [...base, ...extensions]) {
    if (seen.has(item.id)) {
      throw new Error(`Duplicate PF1e registry item id "${item.id}"`);
    }
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}
