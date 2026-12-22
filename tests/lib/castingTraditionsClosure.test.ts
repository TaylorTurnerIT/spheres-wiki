import type { BuilderStore } from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import {
  selectionFromTradition,
  validateTradition,
} from "@spheres-wiki/spheres/castingTraditions/rules";
import type { TraditionData } from "@spheres-wiki/spheres/castingTraditions/types";
import { describe, expect, it } from "vitest";
import { filterBuilderStoreForPreferences } from "@/spheres/castingTraditions/builderFilter";
import {
  serializeBoon,
  serializeDrawback,
  serializeTradition,
} from "@/spheres/castingTraditions/builderSerialization";
import {
  buildDefaultPreferences,
  type ContentPreferences,
  DRS_PUBLISHER_SLUG,
} from "@/spheres/lib/contentPreferences";
import {
  DRAWBACK_PAIRING,
  supersededEntryKey,
  supersededKeysByPolished,
  supersededSphereIdsByPolished,
} from "@/spheres/lib/editionCounterparts";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  EntryRef,
  FeatEntry,
  PowerEdition,
  SphereEntry,
  TalentEntry,
  TraditionEntry,
  TraditionPredicate,
} from "@/spheres/types";
import { loadLiveSpheresStore } from "./_liveCorpusStore";

/**
 * Published Drop Dead Studios sample traditions that deliberately bend generic
 * custom-tradition incompatibility rules (e.g., Card Casting + Ramp Up).
 */
const PUBLISHED_INCOMPATIBILITY_EXCEPTIONS = new Set([
  "alchemist",
  "duel-runner",
  "hearthmage",
]);

function collectPredicateRefs(
  predicate: TraditionPredicate | undefined,
  out: { drawbacks: string[]; boons: string[] },
): void {
  if (!predicate) return;
  if ("drawback" in predicate) out.drawbacks.push(predicate.drawback);
  else if ("boon" in predicate) out.boons.push(predicate.boon);
  else if ("not" in predicate) collectPredicateRefs(predicate.not, out);
  else if ("all" in predicate) {
    for (const child of predicate.all) collectPredicateRefs(child, out);
  } else if ("any" in predicate) {
    for (const child of predicate.any) collectPredicateRefs(child, out);
  }
}

interface CorpusIdSets {
  drawbacks: ReadonlySet<string>;
  boons: ReadonlySet<string>;
  drawbacksAndBoons: ReadonlySet<string>;
  talents: ReadonlySet<string>;
  feats: ReadonlySet<string>;
}

function checkGrantRef(
  prefix: string,
  ref: EntryRef,
  ids: CorpusIdSets,
): string | null {
  if (ref.id.startsWith("any-")) return null;
  const kind = ref.kind;
  if (kind === "drawback" || kind === "sphere-drawback") {
    return ids.drawbacks.has(ref.id)
      ? null
      : `${prefix} grant(${kind}) -> missing "${ref.id}"`;
  }
  if (kind === "boon") {
    return ids.boons.has(ref.id)
      ? null
      : `${prefix} grant(boon) -> missing "${ref.id}"`;
  }
  if (kind === "talent") {
    return ids.talents.has(ref.id)
      ? null
      : `${prefix} grant(talent) -> missing "${ref.id}"`;
  }
  if (kind === "feat") {
    return ids.feats.has(ref.id)
      ? null
      : `${prefix} grant(feat) -> missing "${ref.id}"`;
  }
  return null;
}

function collectEntryPredicateViolations(
  kind: "drawback" | "boon",
  entry: DrawbackEntry | BoonEntry,
  ids: CorpusIdSets,
): string[] {
  const violations: string[] = [];
  const prefix = `${kind}:${entry.id}`;

  for (const ref of entry.incompatible ?? []) {
    if (!ids.drawbacksAndBoons.has(ref)) {
      violations.push(`${prefix} incompatible -> missing "${ref}"`);
    }
  }
  if ("grants" in entry && Array.isArray(entry.grants)) {
    for (const grant of entry.grants) {
      const err = checkGrantRef(prefix, grant, ids);
      if (err) violations.push(err);
    }
  }

  const predRefs = { drawbacks: [] as string[], boons: [] as string[] };
  collectPredicateRefs(entry.requires, predRefs);
  for (const rule of entry.rules ?? []) {
    collectPredicateRefs(rule.when, predRefs);
  }
  for (const dId of predRefs.drawbacks) {
    if (!ids.drawbacks.has(dId)) {
      violations.push(`${prefix} predicate.drawback -> missing "${dId}"`);
    }
  }
  for (const bId of predRefs.boons) {
    if (!ids.boons.has(bId)) {
      violations.push(`${prefix} predicate.boon -> missing "${bId}"`);
    }
  }
  return violations;
}

function buildLiveBuilderStore(): {
  rawStore: BuilderStore;
  drawbacks: DrawbackEntry[];
  boons: BoonEntry[];
  traditions: TraditionEntry[];
  ids: CorpusIdSets;
} {
  const store = loadLiveSpheresStore();
  const drawbacks = [...store.values<DrawbackEntry>("drawback")].filter(
    (d) => d.system === "power",
  );
  const boons = [...store.values<BoonEntry>("boon")].filter(
    (b) => b.system === "power",
  );
  const traditions = [...store.values<TraditionEntry>("tradition")].filter(
    (t) => t.system === "power",
  );
  const powerSpheres = [...store.values<SphereEntry>("sphere")].filter(
    (s) => s.system === "power",
  );
  const sphereById = new Map(powerSpheres.map((s) => [s.id, s]));

  const supersededSphereIds = supersededSphereIdsByPolished(
    powerSpheres,
    store.books,
  );
  const supersededDrawbacks = supersededKeysByPolished(
    drawbacks,
    store.books,
    DRAWBACK_PAIRING.scopeOf,
    supersededSphereIds,
  );
  const supersededBoons = supersededKeysByPolished(boons, store.books);
  const supersededTraditions = supersededKeysByPolished(
    traditions,
    store.books,
  );

  const booksMap = new Map<string, BookMeta>(store.books);
  const rawStore: BuilderStore = {
    drawbacks: drawbacks.map((d) =>
      serializeDrawback(
        d,
        "",
        booksMap,
        sphereById,
        supersededDrawbacks.has(supersededEntryKey(d)),
      ),
    ),
    boons: boons.map((b) =>
      serializeBoon(
        b,
        "",
        booksMap,
        supersededBoons.has(supersededEntryKey(b)),
      ),
    ),
    traditions: traditions.map((t) =>
      serializeTradition(
        t,
        booksMap,
        supersededTraditions.has(supersededEntryKey(t)),
      ),
    ),
  };

  const drawbackIds = new Set(drawbacks.map((d) => d.id));
  const boonIds = new Set(boons.map((b) => b.id));
  const ids: CorpusIdSets = {
    drawbacks: drawbackIds,
    boons: boonIds,
    drawbacksAndBoons: new Set([...drawbackIds, ...boonIds]),
    talents: new Set(
      [...store.values<TalentEntry>("talent")]
        .filter((t) => t.system === "power")
        .map((t) => t.id),
    ),
    feats: new Set([...store.values<FeatEntry>("feat")].map((f) => f.id)),
  };

  return { rawStore, drawbacks, boons, traditions, ids };
}

function collectDanglingCatalogRefs(
  label: string,
  filtered: BuilderStore,
  rawDrawbackIds: ReadonlySet<string>,
  rawBoonIds: ReadonlySet<string>,
): string[] {
  const visibleDrawbacks = new Set(filtered.drawbacks.map((d) => d.id));
  const visibleBoons = new Set(filtered.boons.map((b) => b.id));
  const dangling: string[] = [];

  for (const t of filtered.traditions) {
    for (const ref of t.drawbacks) {
      if (rawDrawbackIds.has(ref.id) && !visibleDrawbacks.has(ref.id)) {
        dangling.push(`${label} ${t.id} drawback "${ref.id}"`);
      }
    }
    for (const ref of t.sphereDrawbacks ?? []) {
      if (rawDrawbackIds.has(ref.id) && !visibleDrawbacks.has(ref.id)) {
        dangling.push(`${label} ${t.id} sphereDrawback "${ref.id}"`);
      }
    }
    for (const ref of t.boons) {
      if (rawBoonIds.has(ref.id) && !visibleBoons.has(ref.id)) {
        dangling.push(`${label} ${t.id} boon "${ref.id}"`);
      }
    }
  }
  return dangling;
}

describe("Casting Traditions post-collision closure & preference soundness (#280)", () => {
  const { rawStore, drawbacks, boons, traditions, ids } =
    buildLiveBuilderStore();

  it("closes all drawback and boon incompatible, requires, rules, and grant references after collision rewriting", () => {
    const violations: string[] = [];

    for (const d of drawbacks) {
      violations.push(...collectEntryPredicateViolations("drawback", d, ids));
    }
    for (const b of boons) {
      violations.push(...collectEntryPredicateViolations("boon", b, ids));
    }

    expect(drawbacks.length).toBeGreaterThan(50);
    expect(boons.length).toBeGreaterThan(10);
    expect(traditions.length).toBeGreaterThan(20);
    expect(violations).toEqual([]);
  });

  it("validates every preset casting tradition against the rules engine with zero unexpected errors", () => {
    const data: TraditionData = { drawbacks, boons };
    const invalid: string[] = [];

    for (const t of traditions) {
      const selection = selectionFromTradition(t, data);
      const errors = validateTradition(selection, data).filter((d) => {
        if (d.severity !== "error") return false;
        // Parameterized/custom placeholder refs outside the catalog are allowed on presets.
        if (d.code === "unknown-drawback" || d.code === "unknown-boon") {
          return false;
        }
        if (
          d.code === "incompatible-selection" &&
          PUBLISHED_INCOMPATIBILITY_EXCEPTIONS.has(t.id)
        ) {
          return false;
        }
        return true;
      });
      if (errors.length > 0) {
        invalid.push(
          `${t.id}: ${errors.map((e) => `${e.code}(${e.message})`).join("; ")}`,
        );
      }
    }

    expect(invalid).toEqual([]);
  });

  it("preserves closed-world catalog references across all three Power editions and DRS toggle states", () => {
    const editions: PowerEdition[] = ["polished", "ultimate", "original"];
    const drsStates: boolean[] = [false, true];
    const dangling: string[] = [];

    for (const powerEdition of editions) {
      for (const hideDrs of drsStates) {
        const prefs: ContentPreferences = {
          ...buildDefaultPreferences(),
          powerEdition,
          hiddenPublishers: hideDrs ? [DRS_PUBLISHER_SLUG] : [],
        };
        const filtered = filterBuilderStoreForPreferences(rawStore, prefs);
        const label = `${powerEdition}/drsHidden=${String(hideDrs)}`;

        expect(filtered.drawbacks.length, label).toBeGreaterThan(0);
        expect(filtered.boons.length, label).toBeGreaterThan(0);
        expect(filtered.traditions.length, label).toBeGreaterThan(0);

        dangling.push(
          ...collectDanglingCatalogRefs(
            label,
            filtered,
            ids.drawbacks,
            ids.boons,
          ),
        );
      }
    }

    expect(dangling).toEqual([]);
  });
});
