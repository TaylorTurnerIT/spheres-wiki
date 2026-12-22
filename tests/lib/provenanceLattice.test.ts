// @vitest-environment happy-dom
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildPagefindFilters } from "@spheres-wiki/core/lib/pagefindMetadata";
import { beforeEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { SYSTEMS } from "@/config/site";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import {
  buildDefaultPreferences,
  buildPagefindPreferenceFilters,
  type ContentPreferences,
  classifyChildCardProvenance,
  classifyEntryProvenance,
  compactProvenance,
  DRS_PUBLISHER_SLUG,
  isEntryVisibleForPreferences,
} from "@/spheres/lib/contentPreferences";
import { inferFromPath } from "@/spheres/lib/inferFromPath";
import { applyDomPreferenceFilters } from "@/spheres/lib/preferencesDomClient";
import type { BookMeta, PowerEdition } from "@/spheres/types";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");

type BookKind = "core" | "pub:drs" | "pub:dds" | "pub:studio-m";
type CardMode = "standalone" | "child-same-edition" | "child-cross-edition";

interface EntryTuple {
  readonly bookKind: BookKind;
  readonly aprilFools: boolean;
  readonly system: string | undefined;
  readonly entryEdition: PowerEdition | undefined;
  readonly superseded: boolean;
  readonly cardMode: CardMode;
}

const BOOK_KINDS: readonly BookKind[] = [
  "core",
  "pub:drs",
  "pub:dds",
  "pub:studio-m",
];
const ENTRY_SYSTEMS: readonly (string | undefined)[] = [
  "power",
  "might",
  "guile",
  "champions",
  "pf1e",
  undefined,
];
const ENTRY_EDITIONS: readonly (PowerEdition | undefined)[] = [
  undefined,
  "polished",
  "ultimate",
  "original",
];
const CARD_MODES: readonly CardMode[] = [
  "standalone",
  "child-same-edition",
  "child-cross-edition",
];
const PUBLISHERS = [
  DRS_PUBLISHER_SLUG,
  "drop-dead-studios",
  "studio-m",
] as const;

function makeBook(kind: BookKind, aprilFools: boolean): BookMeta {
  const publishedDate = aprilFools ? "2024-04-01" : "2024-06-15";
  switch (kind) {
    case "core":
      return {
        slug: "__built-in__",
        title: "Core",
        publisher: "Paizo",
        publishedDate,
      };
    case "pub:drs":
      return {
        slug: "spheres-of-power-polished",
        title: "Spheres of Power: Polished",
        publisher: "Diamond Recreational Studios",
        publishedDate,
      };
    case "pub:dds":
      return {
        slug: "ultimate-spheres-of-power",
        title: "Ultimate Spheres of Power",
        publisher: "Drop Dead Studios",
        publishedDate,
      };
    case "pub:studio-m":
      return {
        slug: "studio-m-handbook",
        title: "Studio M Handbook",
        publisher: "Studio M",
        publishedDate,
      };
  }
}

function powerSet<T>(items: readonly T[]): T[][] {
  const result: T[][] = [[]];
  for (const item of items) {
    const currentLen = result.length;
    for (let i = 0; i < currentLen; i += 1) {
      result.push([...result[i], item]);
    }
  }
  return result;
}

function buildPreferenceLattice(): ContentPreferences[] {
  const editions: readonly PowerEdition[] = [
    "polished",
    "ultimate",
    "original",
  ];
  const publisherSubsets = powerSet(PUBLISHERS);
  const lattice: ContentPreferences[] = [];
  for (const powerEdition of editions) {
    for (const showAprilFools of [false, true]) {
      for (const hiddenPublishers of publisherSubsets) {
        lattice.push({
          ...buildDefaultPreferences(),
          powerEdition,
          showAprilFools,
          hiddenPublishers,
        });
      }
    }
  }
  return lattice;
}

function buildEntryTupleSpace(): EntryTuple[] {
  const basePairs = BOOK_KINDS.flatMap((bookKind) =>
    [false, true].flatMap((aprilFools) =>
      ENTRY_SYSTEMS.map((system) => ({ bookKind, aprilFools, system })),
    ),
  );
  const editionVariants = ENTRY_EDITIONS.flatMap((entryEdition) =>
    [false, true].flatMap((superseded) =>
      CARD_MODES.filter((mode) => mode === "standalone" || entryEdition).map(
        (cardMode) => ({ entryEdition, superseded, cardMode }),
      ),
    ),
  );
  return basePairs.flatMap((base) =>
    editionVariants.map((variant) => ({ ...base, ...variant })),
  );
}

function computeL1Provenance(tuple: EntryTuple): string | undefined {
  const book = makeBook(tuple.bookKind, tuple.aprilFools);
  if (tuple.cardMode === "standalone") {
    const raw = classifyEntryProvenance(
      book,
      tuple.entryEdition,
      tuple.system,
      {
        supersededByPolished: tuple.superseded,
      },
    );
    const policyProv = spheresEntryPolicy.classifyProvenance({
      sourceBook: book,
      entryEdition: tuple.entryEdition,
      system: tuple.system,
      superseded: tuple.superseded,
    });
    expect(policyProv).toBe(compactProvenance(raw) ?? "");
    return compactProvenance(raw);
  }

  const ownerEdition: PowerEdition | undefined =
    tuple.cardMode === "child-same-edition"
      ? tuple.entryEdition
      : tuple.entryEdition === "polished"
        ? "ultimate"
        : "polished";
  return compactProvenance(
    classifyChildCardProvenance(
      book,
      tuple.entryEdition,
      tuple.system,
      ownerEdition,
      tuple.superseded,
    ),
  );
}

function matchesPagefindNativeFilters(
  pageFilters: readonly string[],
  queryFilters: ReturnType<typeof buildPagefindPreferenceFilters>,
): boolean {
  const byFacet = new Map<string, Set<string>>();
  for (const pair of pageFilters) {
    const idx = pair.indexOf(":");
    const facet = pair.slice(0, idx);
    const value = pair.slice(idx + 1);
    const set = byFacet.get(facet) ?? new Set<string>();
    set.add(value);
    byFacet.set(facet, set);
  }
  for (const [facet, cond] of Object.entries(queryFilters)) {
    const values = byFacet.get(facet) ?? new Set<string>();
    if (typeof cond === "string") {
      if (!values.has(cond)) return false;
    } else if (!Array.isArray(cond) && cond.none) {
      if (cond.none.some((disallowed) => values.has(disallowed))) {
        return false;
      }
    }
  }
  return true;
}

function systemDisplayLabel(system: string | undefined): string {
  if (!system) return "General";
  return SYSTEMS[system]?.label ?? "General";
}

function listMarkdownFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listMarkdownFiles(full));
    } else if (entry.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

function parseFrontmatter(filePath: string): Record<string, unknown> {
  const raw = readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  return (parseYaml(match[1]) as Record<string, unknown>) ?? {};
}

describe("4-Layer Provenance / Visibility Lattice Proof (#278)", () => {
  const lattice = buildPreferenceLattice();
  const tupleSpace = buildEntryTupleSpace();

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("enforces non-Power isolation: non-Power systems never emit edition:* or superseded:* provenance tokens", () => {
    const nonPower = new Set(["might", "guile", "champions", "pf1e"]);
    for (const tuple of tupleSpace) {
      const prov = computeL1Provenance(tuple);
      if (tuple.system && nonPower.has(tuple.system)) {
        expect(prov ?? "").not.toMatch(/\bedition:/);
        expect(prov ?? "").not.toMatch(/\bsuperseded:/);
      }
    }
  });

  it("proves Vis_L1 === Vis_L2 === Vis_L3 === Vis_L4 across the full Cartesian tuple x preference lattice", () => {
    expect(lattice).toHaveLength(48);
    expect(tupleSpace.length).toBeGreaterThan(300);

    // Precompute L1 SSR attributes and mount one EntryCard-shaped DOM node per tuple.
    const cards: Array<{
      tuple: EntryTuple;
      prov: string | undefined;
      el: HTMLElement;
      manifestSystem: string;
      pageFilters: string[];
    }> = [];

    const container = document.createElement("div");
    for (let i = 0; i < tupleSpace.length; i += 1) {
      const tuple = tupleSpace[i];
      const prov = computeL1Provenance(tuple);
      const el = document.createElement("div");
      el.className = "entry-card-block";
      el.id = `card-${i}`;
      // Mirror EntryCard.astro L1 contract: omit data-pref-system when provenance is empty.
      const prefSystem = prov ? (tuple.system ?? "") : undefined;
      if (prefSystem !== undefined) el.dataset.prefSystem = prefSystem;
      if (prov !== undefined) el.dataset.prefProvenance = prov;
      container.appendChild(el);

      const manifestSystem = systemDisplayLabel(tuple.system);
      const pageFilters = buildPagefindFilters({
        system: manifestSystem,
        provenance: prov ?? "",
      });
      cards.push({ tuple, prov, el, manifestSystem, pageFilters });
    }
    document.body.appendChild(container);

    const defaultPrefs = buildDefaultPreferences();
    applyDomPreferenceFilters(defaultPrefs, { notify: false });

    for (const prefs of lattice) {
      // Transition P_prev -> prefs through L2 DOM client
      applyDomPreferenceFilters(prefs, { notify: false });
      const pfQueryFilters = buildPagefindPreferenceFilters(prefs);

      for (const item of cards) {
        // L1 canonical visibility evaluated on raw system + SSR provenance
        const visL1 = isEntryVisibleForPreferences(
          item.tuple.system,
          item.prov,
          prefs,
        );
        // L2 DOM client visibility
        const visL2 = !item.el.hidden && item.el.dataset.prefHidden !== "true";
        // L3 Manifest / QuickSearch visibility (uses display label e.g. "Spheres of Power" / "General")
        const visL3 = isEntryVisibleForPreferences(
          item.manifestSystem,
          item.prov,
          prefs,
        );
        // L4 Pagefind native compound filter visibility
        const visL4 = matchesPagefindNativeFilters(
          item.pageFilters,
          pfQueryFilters,
        );

        expect(visL2).toBe(visL1);
        expect(visL3).toBe(visL1);
        expect(visL4).toBe(visL1);
      }

      // Transition back to defaultPrefs to verify un-hiding restoration (needsPreferencePass)
      applyDomPreferenceFilters(defaultPrefs, { notify: false });
      for (const item of cards) {
        const expectedDefault = isEntryVisibleForPreferences(
          item.tuple.system,
          item.prov,
          defaultPrefs,
        );
        const actualDefault =
          !item.el.hidden && item.el.dataset.prefHidden !== "true";
        expect(actualDefault).toBe(expectedDefault);
      }
    }
  }, 20_000);

  it("proves lattice algebraic laws: core invariance, April Fools monotonicity, non-Power edition invariance, and DRS supersession restoration", () => {
    const coreBook = makeBook("core", true);
    const coreProv = compactProvenance(
      classifyEntryProvenance(coreBook, "original", "power", {
        supersededByPolished: true,
      }),
    );
    expect(coreProv).toBeUndefined();
    for (const prefs of lattice) {
      expect(isEntryVisibleForPreferences("power", coreProv, prefs)).toBe(true);
    }

    // April Fools monotonicity: hiding April Fools can never reveal an entry that was hidden when shown.
    const afBook = makeBook("pub:studio-m", true);
    const afProv = compactProvenance(
      classifyEntryProvenance(afBook, "ultimate", "power"),
    );
    for (const prefs of lattice) {
      const hiddenAf = { ...prefs, showAprilFools: false };
      const shownAf = { ...prefs, showAprilFools: true };
      const vOff = isEntryVisibleForPreferences("power", afProv, hiddenAf);
      const vOn = isEntryVisibleForPreferences("power", afProv, shownAf);
      expect(Number(vOff)).toBeLessThanOrEqual(Number(vOn));
    }

    // Non-Power edition invariance across all non-Power systems.
    const ddsBook = makeBook("pub:dds", false);
    for (const sys of ["might", "guile", "champions", "pf1e"]) {
      const prov = compactProvenance(
        classifyEntryProvenance(ddsBook, "original", sys, {
          supersededByPolished: true,
        }),
      );
      for (const hiddenPublishers of powerSet(PUBLISHERS)) {
        const vPol = isEntryVisibleForPreferences(sys, prov, {
          ...buildDefaultPreferences(),
          powerEdition: "polished",
          hiddenPublishers,
        });
        const vUlt = isEntryVisibleForPreferences(sys, prov, {
          ...buildDefaultPreferences(),
          powerEdition: "ultimate",
          hiddenPublishers,
        });
        const vOrig = isEntryVisibleForPreferences(sys, prov, {
          ...buildDefaultPreferences(),
          powerEdition: "original",
          hiddenPublishers,
        });
        expect(vPol).toBe(vUlt);
        expect(vUlt).toBe(vOrig);
      }
    }

    // Hiding DRS_PUBLISHER_SLUG restores superseded:polished entries in polished mode.
    const supersededProv = compactProvenance(
      classifyEntryProvenance(ddsBook, "ultimate", "power", {
        supersededByPolished: true,
      }),
    );
    const polishedDefault = buildDefaultPreferences();
    const polishedWithoutDrs = {
      ...polishedDefault,
      hiddenPublishers: [DRS_PUBLISHER_SLUG],
    };
    expect(
      isEntryVisibleForPreferences("power", supersededProv, polishedDefault),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences("power", supersededProv, polishedWithoutDrs),
    ).toBe(true);
    expect(
      matchesPagefindNativeFilters(
        buildPagefindFilters({
          system: "Spheres of Power",
          provenance: supersededProv ?? "",
        }),
        buildPagefindPreferenceFilters(polishedWithoutDrs),
      ),
    ).toBe(true);
  });

  it("proves L3 === L4 across every live content entry in src/content/", () => {
    const bookMetaMap = new Map<string, BookMeta>();
    for (const dirent of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
      if (!dirent.isDirectory()) continue;
      const yamlPath = path.join(CONTENT_DIR, dirent.name, "_book.yaml");
      if (!existsSync(yamlPath)) continue;
      const raw = (parseYaml(readFileSync(yamlPath, "utf8")) ?? {}) as Record<
        string,
        unknown
      >;
      bookMetaMap.set(dirent.name, {
        slug: dirent.name,
        title: String(raw.title ?? dirent.name),
        publisher: String(raw.publisher ?? ""),
        publishedDate: String(raw.publishedDate ?? "1970-01-01"),
        edition: raw.edition as PowerEdition | undefined,
      });
    }

    const prefSamples = [
      buildDefaultPreferences(),
      { ...buildDefaultPreferences(), powerEdition: "ultimate" as const },
      { ...buildDefaultPreferences(), powerEdition: "original" as const },
      {
        ...buildDefaultPreferences(),
        hiddenPublishers: [DRS_PUBLISHER_SLUG],
      },
      {
        ...buildDefaultPreferences(),
        hiddenPublishers: ["studio-m"],
        showAprilFools: false,
      },
    ];
    const pfFiltersBySample = prefSamples.map((p) =>
      buildPagefindPreferenceFilters(p),
    );

    let checked = 0;
    for (const filePath of listMarkdownFiles(CONTENT_DIR)) {
      const rel = path.relative(CONTENT_DIR, filePath).replaceAll("\\", "/");
      const [bookSlug, ...rest] = rel.split("/");
      const inferred = inferFromPath(rest.join("/"));
      if (!inferred.type || inferred.type === "tag") continue;
      const fm = parseFrontmatter(filePath);
      const system = inferred.system ?? (fm.system as string | undefined);
      const book = bookMetaMap.get(bookSlug);
      const prov = compactProvenance(
        classifyEntryProvenance(
          book,
          fm.edition as PowerEdition | undefined,
          system,
        ),
      );
      const displaySystem = systemDisplayLabel(system);
      const pageFilters = buildPagefindFilters({
        system: displaySystem,
        provenance: prov ?? "",
      });

      for (let i = 0; i < prefSamples.length; i += 1) {
        const visL3 = isEntryVisibleForPreferences(
          displaySystem,
          prov,
          prefSamples[i],
        );
        const visL4 = matchesPagefindNativeFilters(
          pageFilters,
          pfFiltersBySample[i],
        );
        expect(visL4).toBe(visL3);
      }
      checked += 1;
    }
    expect(checked).toBeGreaterThan(1000);
  }, 20_000);
});
