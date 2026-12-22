import {
  type ClassProgressionProvider,
  EMPTY_PROGRESSION_RESULT,
  type Pf1eClassProgressionInput,
  type Pf1eClassProgressionResult,
} from "@spheres-wiki/pf1e/contracts/classProgression";

const CASTER_LEVEL_MID = [
  0, 1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 9, 9, 10, 11, 12, 12, 13, 14, 15,
];
const CASTER_LEVEL_LOW = [
  0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10,
];

export function computeCasterLevel(level: number, tier: string): number {
  if (tier === "high") return level;
  if (tier === "mid") return CASTER_LEVEL_MID[level - 1] ?? 0;
  if (tier === "low") return CASTER_LEVEL_LOW[level - 1] ?? 0;
  return 0;
}

export function computeMagicTalents(level: number, tier: string): number {
  if (tier === "high") return level + 2;
  if (tier === "mid") return Math.floor((3 * level) / 4) + 2;
  return Math.floor(level / 2) + 2;
}

export const SPHERES_BONUS_TALENTS_TOOLTIP_ID =
  "class-table-bonus-talents-desc";
export const SPHERES_CAM_TOOLTIP_ID = "class-table-cam-desc";

const SPHERES_BONUS_TALENTS_DESC =
  "All characters gain two bonus magic talents the first time they gain a level in a class with the casting class feature, regardless of which class is chosen.";
const SPHERES_CAM_DESC = "Casting Ability Modifier";

const SPHERES_CASTING_HEADERS = [
  "Caster Level",
  "Magic Talents",
  "Spell Pool",
] as const;

const SPHERES_CASTING_TOOLTIPS = [
  { id: SPHERES_BONUS_TALENTS_TOOLTIP_ID, text: SPHERES_BONUS_TALENTS_DESC },
  { id: SPHERES_CAM_TOOLTIP_ID, text: SPHERES_CAM_DESC },
] as const;

/**
 * Spheres of Power / Champions casting progression columns (`Caster Level`,
 * `Magic Talents`, and `Spell Pool`) supplied via the PF1e
 * `ClassProgressionProvider` contract.
 */
export const spheresClassProgressionProvider: ClassProgressionProvider = {
  getProgression(cls: Pf1eClassProgressionInput): Pf1eClassProgressionResult {
    const tier = cls.casterTier;
    if (!tier || tier === "none") {
      return EMPTY_PROGRESSION_RESULT;
    }

    return {
      headers: SPHERES_CASTING_HEADERS,
      tooltips: SPHERES_CASTING_TOOLTIPS,
      cellsAtLevel(lvl: number) {
        const rawMt = computeMagicTalents(lvl, tier);
        const mtDisplay =
          lvl === 1
            ? `${rawMt - 2} <span class="tt" tabindex="0" data-tooltip="${SPHERES_BONUS_TALENTS_DESC}" aria-describedby="${SPHERES_BONUS_TALENTS_TOOLTIP_ID}">(+2)</span>`
            : String(rawMt - 2);
        return [
          String(computeCasterLevel(lvl, tier)),
          mtDisplay,
          `${lvl} + <span class="tt" tabindex="0" data-tooltip="${SPHERES_CAM_DESC}" aria-describedby="${SPHERES_CAM_TOOLTIP_ID}">CAM</span>`,
        ];
      },
    };
  },
};
