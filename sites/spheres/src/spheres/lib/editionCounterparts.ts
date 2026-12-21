/**
 * Polished <-> Ultimate <-> Original pairing facade for Power entries.
 *
 * Implementation lives in cohesive submodules under `./editions/`:
 * - `editionCore.ts`: edition guards, compatibility modes, indexing, supersession
 * - `editionPairings.ts`: per-type pairing registries and talent edition index
 * - `editionUi.ts`: switcher pills, mismatch notices, labels, and display helpers
 */

export {
  arePowerEditionsCompatible,
  buildEditionInfo,
  buildSupersededByPolishedKeys,
  type EditionCompatibilityMode,
  editionCacheKey,
  getEditionInfo,
  indexPowerEditions,
  isNoindexPowerEdition,
  isPowerEdition,
  POWER_EDITIONS,
  powerEntryEdition,
  preferredEditionEntry,
  supersededByPolishedChecker,
  supersededEntryKey,
  supersededKeysByPolished,
  supersededSphereIdsByPolished,
} from "./editions/editionCore";
export {
  ARCHETYPE_FEATURE_PAIRING,
  ARCHETYPE_PAIRING,
  BOON_PAIRING,
  buildTalentEditionIndex,
  CLASS_FEATURE_PAIRING,
  CLASS_PAIRING,
  CLASS_TRAIT_PAIRING,
  DRAWBACK_PAIRING,
  featPairing,
  SPHERE_PAIRING,
  TALENT_SCOPE,
  TRADITION_PAIRING,
  talentEditionInfo,
  talentRouteSpheres,
} from "./editions/editionPairings";
export {
  counterpartOptions,
  type EditionInfo,
  editionLabels,
  editionMismatchNotices,
  hasEditionUi,
  makeEditionInfo,
} from "./editions/editionUi";
