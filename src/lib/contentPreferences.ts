import { SYSTEMS } from "@/config/site";
import type { BookMeta } from "@/lib/types";

/**
 * Canonical content provenance buckets used for `/preferences/` filtering (#46).
 *
 * Classification policy (evaluated in strict precedence order):
 * 1. Unknown / missing book metadata, built-in (`__built-in__`, `__system__`),
 *    or base Pathfinder rules (`Paizo`): `"core"` — always visible.
 * 2. April Fools releases (published on April 1st, `YYYY-04-01`, e.g.
 *    `catgirl-handbook`, `jesters-handbook`): `"april-fools"` — controlled by
 *    `pref:<system>-april-fools`. Checked before publisher so Drop Dead Studios
 *    April Fools books are toggleable independently of official content.
 * 3. Diamond Recreational Studios books (`diamond-spheres-*`): `"polished"` —
 *    controlled by `pref:<system>-polished`.
 * 4. Non-official external publishers (e.g. `Studio M—`, `Studio M-`,
 *    `Lost Spheres Publishing`, `Legendary Games`): `"third-party"` —
 *    controlled by `pref:<system>-third-party`.
 * 5. Pre-Ultimate original-only Spheres of Power editions (reserved for books
 *    explicitly marked as original-edition only): `"original"` — controlled by
 *    `pref:power-original`.
 * 6. Official Drop Dead Studios core & supplement releases (including
 *    `ultimate-spheres-of-power`, `spheres-of-might`, `spheres-of-guile`,
 *    `champions-of-the-spheres`, handbooks, and Spheres Apocrypha): `"official"`
 *    — always visible under default settings and when viewing official rules.
 */
export type ContentProvenance =
  | "core"
  | "official"
  | "original"
  | "polished"
  | "third-party"
  | "april-fools";

export type PreferenceMap = Record<string, boolean>;

export const PREF_STORAGE_PREFIX = "pref:";
export const STANDARD_PREF_KINDS = [
  "polished",
  "third-party",
  "april-fools",
] as const;

const APRIL_FOOLS_SLUGS = new Set(["catgirl-handbook", "jesters-handbook"]);
const ORIGINAL_POWER_ONLY_SLUGS = new Set(["spheres-of-power-original"]);
const SYSTEM_LABELS_TO_IDS: Record<string, string> = Object.fromEntries(
  Object.entries(SYSTEMS).flatMap(([id, cfg]) => [
    [id.toLowerCase(), id],
    [cfg.label.toLowerCase(), id],
    [cfg.cssKey.toLowerCase(), id],
  ]),
);

/** Classify a book's metadata into a deterministic provenance bucket. */
export function classifyBookProvenance(
  book?: Pick<BookMeta, "slug" | "publisher" | "publishedDate"> | null,
): ContentProvenance {
  if (!book) return "core";
  const slug = (book.slug ?? "").trim().toLowerCase();
  const publisher = (book.publisher ?? "").trim();
  const publishedDate = (book.publishedDate ?? "").trim();

  if (
    slug === "__built-in__" ||
    publisher === "__system__" ||
    publisher === "Paizo" ||
    publisher === "" ||
    publisher === "Unknown"
  ) {
    return "core";
  }
  if (APRIL_FOOLS_SLUGS.has(slug) || /-04-01$/.test(publishedDate)) {
    return "april-fools";
  }
  if (publisher === "Diamond Recreational Studios") {
    return "polished";
  }
  if (publisher !== "Drop Dead Studios") {
    return "third-party";
  }
  if (ORIGINAL_POWER_ONLY_SLUGS.has(slug)) {
    return "original";
  }
  return "official";
}

/** Build the default preference map (all standard toggles on, Power on Ultimate). */
export function buildDefaultPreferences(
  systemIds: readonly string[] = Object.keys(SYSTEMS),
): PreferenceMap {
  const defaults: PreferenceMap = {
    "power-original": false,
    "power-ultimate": true,
  };
  for (const system of systemIds) {
    for (const kind of STANDARD_PREF_KINDS) {
      defaults[`${system}-${kind}`] = true;
    }
  }
  return defaults;
}

/** Normalize a system id or display label (e.g. "Spheres of Power") to its registry key. */
function normalizePreferenceSystem(system?: string | null): string | null {
  if (!system) return null;
  return SYSTEM_LABELS_TO_IDS[system.trim().toLowerCase()] ?? null;
}

/** Read the active preference map from storage, falling back cleanly to defaults. */
export function readPreferences(
  storage?: Pick<Storage, "getItem"> | null,
  systemIds: readonly string[] = Object.keys(SYSTEMS),
): PreferenceMap {
  const prefs = buildDefaultPreferences(systemIds);
  const store =
    storage ??
    (typeof globalThis.localStorage !== "undefined"
      ? globalThis.localStorage
      : null);
  if (!store) return prefs;

  for (const key of Object.keys(prefs)) {
    try {
      const raw = store.getItem(`${PREF_STORAGE_PREFIX}${key}`);
      if (raw === "true" || raw === "false") {
        prefs[key] = raw === "true";
      }
    } catch {
      // Ignore storage access failures in restricted environments.
    }
  }
  return prefs;
}

/** Return true if any filterable provenance toggle is turned off. */
export function hasActivePreferenceExclusions(prefs: PreferenceMap): boolean {
  for (const system of Object.keys(SYSTEMS)) {
    for (const kind of STANDARD_PREF_KINDS) {
      if (prefs[`${system}-${kind}`] === false) return true;
    }
  }
  return false;
}

/**
 * Evaluate whether an entry in `system` with `provenance` should be visible
 * under the active preference map. Unknown/core provenance always fails open.
 */
export function isEntryVisibleForPreferences(
  system: string | null | undefined,
  provenance: string | null | undefined,
  prefs: PreferenceMap,
): boolean {
  if (!provenance || provenance === "core" || provenance === "official") {
    return true;
  }
  const sysId = normalizePreferenceSystem(system);
  if (!sysId) return true;

  if (provenance === "original") {
    return sysId === "power" ? prefs["power-original"] === true : true;
  }
  if (
    provenance === "polished" ||
    provenance === "third-party" ||
    provenance === "april-fools"
  ) {
    return prefs[`${sysId}-${provenance}`] !== false;
  }
  return true;
}

/** Compact provenance tag for serialized JSON payloads (omits always-visible buckets). */
export function compactProvenance(
  provenance: ContentProvenance,
): ContentProvenance | undefined {
  return provenance === "core" || provenance === "official"
    ? undefined
    : provenance;
}
