import fs from "node:fs";
import path from "node:path";
import { levelLabel } from "@spheres-wiki/core/lib/levelLabel";
import type { SwapFeature } from "@spheres-wiki/pf1e/lib/archetypeSwap";
import {
  verifyArchetypeSwapDomInvariants,
  verifyArchetypeSwapInvariants,
} from "@spheres-wiki/pf1e/lib/archetypeSwapInvariants";
import { resolveClassAttachments } from "@spheres-wiki/pf1e/lib/classAttachments";
import type {
  Pf1eArchetypeEntry,
  Pf1eArchetypeFeatureEntry,
  Pf1eClassEntry,
  Pf1eClassFeatureEntry,
} from "@spheres-wiki/pf1e/types";
import { Window } from "happy-dom";
import { describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import { buildSpheresEntryStore } from "../../sites/spheres/src/spheres/entryStore";
import { SPHERES_CROSS_EDITION_FEATURE_ALIASES } from "../../sites/spheres/src/spheres/lib/classFeatureRoutes";
import { normalizeEntryData } from "../../sites/spheres/src/spheres/lib/entryNormalization";
import type { AnyEntry, BookMeta } from "../../sites/spheres/src/spheres/types";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");
const ACF_SUFFIX = "-alternate-class-features";

interface LoadedCorpus {
  store: ReturnType<typeof buildSpheresEntryStore>;
  bookMetaMap: Map<string, BookMeta>;
  bodyByKey: Map<string, string>;
}

let cachedCorpus: LoadedCorpus | null = null;

function loadLiveCorpus(): LoadedCorpus {
  if (cachedCorpus) return cachedCorpus;
  const bookMetaMap = new Map<string, BookMeta>();
  const bodyByKey = new Map<string, string>();
  const books: Parameters<typeof buildSpheresEntryStore>[0][number][] = [];

  for (const slug of fs.readdirSync(CONTENT_DIR).sort()) {
    const bookFile = path.join(CONTENT_DIR, slug, "_book.yaml");
    if (!fs.existsSync(bookFile)) continue;
    const meta = parseYaml(fs.readFileSync(bookFile, "utf8"));
    bookMetaMap.set(slug, { slug, ...meta });

    const files = fs.globSync(
      "*/{classes,class-features,archetypes,archetype-features}/**/*.md",
      { cwd: path.join(CONTENT_DIR, slug) },
    );
    const entries = files.sort().map((file) => {
      const text = fs.readFileSync(path.join(CONTENT_DIR, slug, file), "utf8");
      const parts = text.split(/^---\r?$/m);
      const frontmatter = parts[1] ?? "";
      const body = parts.slice(2).join("---");
      const entry = {
        ...normalizeEntryData(parseYaml(frontmatter) ?? {}, file),
        sourceBook: slug,
      } as AnyEntry;
      if (entry.type === "archetype-feature") {
        bodyByKey.set(`${slug}:${entry.system}:${entry.id}`, body);
      }
      return entry;
    });
    books.push({ ...meta, slug, sourceBookTitle: meta.title, entries });
  }

  cachedCorpus = {
    store: buildSpheresEntryStore(books),
    bookMetaMap,
    bodyByKey,
  };
  return cachedCorpus;
}

function toSwapFeatures(
  archetypes: readonly Pf1eArchetypeEntry[],
  archetypeFeatures: readonly Pf1eArchetypeFeatureEntry[],
  bodyByKey: ReadonlyMap<string, string>,
  scopeBySystem = false,
): Array<SwapFeature & { html: string }> {
  const keyOf = (system: string, id: string) =>
    scopeBySystem ? `${system}:${id}` : id;
  const actualByCanonical = new Map(
    archetypes.map((arc) => [
      keyOf(arc.system, arc.canonicalId ?? arc.id),
      keyOf(arc.system, arc.id),
    ]),
  );
  const compatByArchetype = new Map(
    archetypes
      .filter((arc) => arc.compatibleWith && arc.compatibleWith.length > 0)
      .map((arc) => [
        keyOf(arc.system, arc.id),
        (arc.compatibleWith ?? []).map(
          (partner) =>
            actualByCanonical.get(keyOf(arc.system, partner)) ??
            keyOf(arc.system, partner),
        ),
      ]),
  );

  return archetypeFeatures.map((entry) => {
    const rawArcId = entry.isAlternateClassFeature
      ? entry.id
      : entry.archetypeId;
    const swapArchetypeId = keyOf(entry.system, rawArcId);
    const rawId = entry.canonicalId ?? entry.id;
    const html =
      bodyByKey.get(`${entry.sourceBook}:${entry.system}:${rawId}`) ?? "";
    const compat = compatByArchetype.get(swapArchetypeId);
    return {
      featureId: keyOf(entry.system, entry.id),
      name: entry.name,
      archetypeId: swapArchetypeId,
      level: entry.level,
      replaces: entry.replaces ?? [],
      alters: entry.alters ?? [],
      mutuallyExclusive: entry.mutuallyExclusive !== false,
      ...(entry.nonExclusiveTargets?.length
        ? { nonExclusiveTargets: entry.nonExclusiveTargets }
        : {}),
      ...(compat?.length ? { compatibleWith: compat } : {}),
      classOverrides: entry.classOverrides ?? {},
      html,
    };
  });
}

function normalizeLevels(level: number | number[]): number[] {
  return Array.isArray(level) ? level : [level];
}

function mountDomGlobals(): () => void {
  const win = new Window({ url: "https://spheres.wiki/" });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", win.document);
  vi.stubGlobal("Element", win.Element);
  vi.stubGlobal("HTMLElement", win.HTMLElement);
  vi.stubGlobal("Node", win.Node);
  return () => {
    vi.unstubAllGlobals();
    win.close();
  };
}

function renderSyntheticClassDom(
  baseFeatures: Array<{ id: string; name: string; level: number | number[] }>,
  progressionRows: Array<{
    levelLabel: string;
    bab: string;
    fort: string;
    specialHtml: string;
  }>,
): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `
    <span id="class-val-hitDie">10</span>
    <span id="class-val-skillRanks">4</span>
    <span id="class-val-classSkills">Acrobatics, Bluff, Spellcraft</span>
    <nav class="sphere-mobile-toc-body">${baseFeatures
      .map(
        (f) =>
          `<div><a href="#${f.id}" class="sphere-mobile-toc-link">${f.name}</a></div>`,
      )
      .join("")}</nav>
    <table class="class-progression-table">
      <thead><tr><th>Level</th><th>Base Attack Bonus</th><th>Fort Save</th><th>Special</th></tr></thead>
      <tbody>
        ${progressionRows
          .map(
            (r) =>
              `<tr><td>${r.levelLabel}</td><td>${r.bab}</td><td>${r.fort}</td><td>${r.specialHtml}</td></tr>`,
          )
          .join("")}
      </tbody>
    </table>
    <main>${baseFeatures
      .map(
        (f) =>
          `<div class="class-feature" id="${f.id}" data-name="${f.name}" data-level='${JSON.stringify(f.level)}' data-astro-cid-x><h2 class="class-feature-heading" data-astro-cid-x><span><a class="class-feature-name-link" href="#${f.id}">${f.name}</a> <span class="class-feature-sep">|</span><span class="class-feature-level"> ${levelLabel(f.level)}</span></span><span class="talent-source">Core</span></h2><div class="entry-description"><p>Base ${f.name} rules.</p></div></div>`,
      )
      .join("")}</main>
    <ul class="toc-list">${baseFeatures
      .map(
        (f) =>
          `<li class="toc-category" data-toc-section="${f.id}"><a href="#${f.id}" class="toc-cat-link"><span>${f.name}</span><span class="toc-cat-level">${Math.min(...normalizeLevels(f.level))}th</span></a></li>`,
      )
      .join("")}</ul>
  `;
  return root;
}

function featureTargetIds(af: Pf1eArchetypeFeatureEntry): string[] {
  return [
    ...(af.replaces ?? []),
    ...(af.alters ?? []),
    ...(af.nonExclusiveTargets ?? []),
  ];
}

function collectSphereGraphErrors(
  classMap: ReadonlyMap<string, Pf1eClassEntry>,
  featuresByClass: ReadonlyMap<string, Pf1eClassFeatureEntry[]>,
  sources: Parameters<typeof resolveClassAttachments>[2],
): { checkedClasses: number; errors: string[] } {
  const errors: string[] = [];
  let checkedClasses = 0;

  for (const cls of classMap.values()) {
    if (cls.system === "pf1e") continue;
    checkedClasses += 1;
    const base = featuresByClass.get(`${cls.system}:${cls.id}`) ?? [];
    const baseIds = new Set(base.map((f) => f.id));
    const attached = resolveClassAttachments(cls, base, sources);
    for (const af of attached.archetypeFeatures) {
      for (const target of featureTargetIds(af)) {
        if (!baseIds.has(target)) {
          errors.push(
            `${cls.system}:${cls.id} (${af.id}) -> unresolved target "${target}"`,
          );
        }
      }
    }
  }
  return { checkedClasses, errors };
}

function checkAcfTargetRef(
  af: Pf1eArchetypeFeatureEntry,
  classMap: ReadonlyMap<string, Pf1eClassEntry>,
  errors: string[],
): void {
  if (!af.archetypeId.endsWith(ACF_SUFFIX)) {
    errors.push(`ACF ${af.system}:${af.id} missing ${ACF_SUFFIX} suffix`);
    return;
  }
  const classId = af.archetypeId.slice(0, -ACF_SUFFIX.length);
  if (
    !classMap.has(`${af.system}:${classId}`) &&
    !classMap.has(`pf1e:${classId}`)
  ) {
    errors.push(
      `ACF ${af.system}:${af.id} references unknown class "${classId}"`,
    );
  }
}

function collectPf1eGraphErrors(
  classMap: ReadonlyMap<string, Pf1eClassEntry>,
  archetypeMap: ReadonlyMap<string, Pf1eArchetypeEntry>,
  archetypeFeatureMap: ReadonlyMap<string, Pf1eArchetypeFeatureEntry>,
): { checkedFeatures: number; errors: string[] } {
  const errors: string[] = [];
  let checkedFeatures = 0;

  for (const af of archetypeFeatureMap.values()) {
    if (af.isAlternateClassFeature) {
      checkAcfTargetRef(af, classMap, errors);
      continue;
    }
    const arc = archetypeMap.get(`${af.system}:${af.archetypeId}`);
    if (!arc) {
      errors.push(
        `Feature ${af.system}:${af.id} references unknown archetype "${af.archetypeId}"`,
      );
      continue;
    }
    const isPf1eOwner =
      !classMap.has(`${arc.system}:${arc.className}`) &&
      classMap.has(`pf1e:${arc.className}`);
    if (!isPf1eOwner) continue;
    checkedFeatures += 1;
    for (const target of featureTargetIds(af)) {
      if (!target.startsWith("pf1e-")) {
        errors.push(
          `PF1e feature ${af.system}:${af.id} targets non-pf1e id "${target}"`,
        );
      }
    }
  }
  return { checkedFeatures, errors };
}

describe("PF1e archetype swap formal invariants (#277, #279)", () => {
  it("verifies symmetry, MIS, downward closure, idempotence, associativity, commutativity, and DOM invertibility on synthetic classes", () => {
    const baseIds = new Set([
      "bonus-feat",
      "sneak-attack",
      "evasion",
      "trap-sense",
    ]);
    const baseNames = new Map([
      ["bonus-feat", "Bonus Feat"],
      ["sneak-attack", "Sneak Attack"],
      ["evasion", "Evasion"],
      ["trap-sense", "Trap Sense"],
    ]);
    const baseLevels = new Map([
      ["bonus-feat", 2],
      ["sneak-attack", 1],
      ["evasion", 2],
      ["trap-sense", 3],
    ]);
    const grantLevels = (id: string) =>
      id === "bonus-feat"
        ? [2, 4, 8]
        : id === "sneak-attack"
          ? [1, 3, 5]
          : id === "trap-sense"
            ? [3, 6]
            : [2];

    const features: Array<SwapFeature & { html: string }> = [
      {
        featureId: "a-feat-4",
        name: "Arc A 4th",
        archetypeId: "arc-a",
        level: 4,
        replaces: ["bonus-feat"],
        alters: [],
        mutuallyExclusive: true,
        classOverrides: {
          classSkills: "Arc A adds Diplomacy as a class skill.",
          hitDie: "d8",
        },
        html: "<p>This replaces the bonus feat gained at 4th level.</p>",
      },
      {
        featureId: "b-feat-8",
        name: "Arc B 8th",
        archetypeId: "arc-b",
        level: 8,
        replaces: ["bonus-feat"],
        alters: [],
        mutuallyExclusive: true,
        classOverrides: {
          babProgression: "full",
        },
        html: "<p>This replaces the bonus feat gained at 8th level.</p>",
      },
      {
        featureId: "c-evasion",
        name: "Arc C Evasion",
        archetypeId: "arc-c",
        level: 2,
        replaces: ["evasion"],
        alters: ["sneak-attack"],
        mutuallyExclusive: true,
        classOverrides: {
          fortSaveProgression: "good",
        },
        html: "<p>This replaces evasion and alters sneak attack.</p>",
      },
      {
        featureId: "d-conflict",
        name: "Arc D Conflict",
        archetypeId: "arc-d",
        level: 2,
        replaces: ["evasion"],
        alters: [],
        mutuallyExclusive: true,
        classOverrides: {},
        html: "<p>This replaces evasion.</p>",
      },
      {
        featureId: "e-non-excl",
        name: "Arc E Non-Exclusive",
        archetypeId: "arc-e",
        level: 3,
        replaces: [],
        alters: ["trap-sense"],
        mutuallyExclusive: false,
        classOverrides: {
          classSkills: "Arc E removes Bluff as a class skill.",
        },
        html: "<p>This alters trap sense without exclusivity.</p>",
      },
    ];

    const report = verifyArchetypeSwapInvariants({
      classId: "synthetic-rogue",
      baseIds,
      baseNames,
      baseLevels,
      grantLevels,
      archetypeIds: ["arc-a", "arc-b", "arc-c", "arc-d", "arc-e"],
      features,
      maxSubsetSize: 4,
    });

    expect(report.checkedPairs).toBe(10);
    expect(report.checkedMaximalSets).toBe(2);
    expect(report.checkedSubsets).toBeGreaterThanOrEqual(15);
    expect(report.truncation).toEqual({
      upwardClosurePairsTotal: 1,
      upwardClosurePairsChecked: 1,
      upwardClosureThirdsTotal: 5,
      upwardClosureThirdsChecked: 5,
      upwardClosureTruncated: false,
      subsetsTruncated: false,
      maximalSetsTruncated: false,
      downwardClosureSampledCliques: 0,
      anyTruncated: false,
    });
    expect(report.violations).toEqual([]);

    const restoreGlobals = mountDomGlobals();
    try {
      const domRoot = renderSyntheticClassDom(
        [
          { id: "sneak-attack", name: "Sneak Attack", level: [1, 3, 5] },
          { id: "bonus-feat", name: "Bonus Feat", level: [2, 4, 8] },
          { id: "evasion", name: "Evasion", level: 2 },
          { id: "trap-sense", name: "Trap Sense", level: [3, 6] },
        ],
        [
          {
            levelLabel: "1st",
            bab: "+0",
            fort: "+0",
            specialHtml:
              '<a href="#sneak-attack" class="table-feature-link">Sneak Attack</a>',
          },
          {
            levelLabel: "2nd",
            bab: "+1",
            fort: "+0",
            specialHtml:
              '<a href="#bonus-feat" class="table-feature-link">Bonus Feat</a>, <a href="#evasion" class="table-feature-link">Evasion</a>',
          },
          {
            levelLabel: "3rd",
            bab: "+2",
            fort: "+1",
            specialHtml:
              '<a href="#sneak-attack" class="table-feature-link">Sneak Attack</a>, <a href="#trap-sense" class="table-feature-link">Trap Sense</a>',
          },
          {
            levelLabel: "4th",
            bab: "+3",
            fort: "+1",
            specialHtml: "Bonus feat",
          },
          {
            levelLabel: "5th",
            bab: "+3",
            fort: "+1",
            specialHtml: "Sneak attack",
          },
          {
            levelLabel: "6th",
            bab: "+4",
            fort: "+2",
            specialHtml: "Trap sense",
          },
          {
            levelLabel: "7th",
            bab: "+5",
            fort: "+2",
            specialHtml: "—",
          },
          {
            levelLabel: "8th",
            bab: "+6/+1",
            fort: "+2",
            specialHtml: "Bonus feat",
          },
        ],
      );

      const domViolations = verifyArchetypeSwapDomInvariants({
        classId: "synthetic-rogue",
        root: domRoot,
        features,
        archetypeName: (id) => id.toUpperCase(),
        subsets: [
          ["arc-a"],
          ["arc-a", "arc-b"],
          ["arc-a", "arc-b", "arc-c"],
          ["arc-a", "arc-b", "arc-c", "arc-e"],
        ],
      });
      expect(domViolations).toEqual([]);
    } finally {
      restoreGlobals();
    }
  });

  it("enforces referential graph integrity across every live class, archetype, and ACF in src/content/", () => {
    const { store, bookMetaMap } = loadLiveCorpus();
    const classMap = store.of<Pf1eClassEntry>("class");
    const classFeatureMap = store.of<Pf1eClassFeatureEntry>("class-feature");
    const archetypeMap = store.of<Pf1eArchetypeEntry>("archetype");
    const archetypeFeatureMap =
      store.of<Pf1eArchetypeFeatureEntry>("archetype-feature");

    const sources = {
      classTraits: [],
      archetypes: [...archetypeMap.values()],
      archetypeFeatures: [...archetypeFeatureMap.values()],
      bookMetaMap,
      featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    };

    const featuresByClass = new Map<string, Pf1eClassFeatureEntry[]>();
    for (const cf of classFeatureMap.values()) {
      const key = `${cf.system}:${cf.className}`;
      const list = featuresByClass.get(key) ?? [];
      list.push(cf);
      featuresByClass.set(key, list);
    }

    const sphereResult = collectSphereGraphErrors(
      classMap,
      featuresByClass,
      sources,
    );
    const pf1eResult = collectPf1eGraphErrors(
      classMap,
      archetypeMap,
      archetypeFeatureMap,
    );

    expect(sphereResult.checkedClasses).toBeGreaterThan(20);
    expect(pf1eResult.checkedFeatures).toBeGreaterThan(1000);
    expect([...sphereResult.errors, ...pf1eResult.errors]).toEqual([]);
  });

  it("proves symmetry, MIS, downward closure, idempotence, associativity, and commutativity across every live Spheres class in src/content/", () => {
    const { store, bookMetaMap, bodyByKey } = loadLiveCorpus();
    const classMap = store.of<Pf1eClassEntry>("class");
    const classFeatureMap = store.of<Pf1eClassFeatureEntry>("class-feature");
    const archetypeMap = store.of<Pf1eArchetypeEntry>("archetype");
    const archetypeFeatureMap =
      store.of<Pf1eArchetypeFeatureEntry>("archetype-feature");

    const sources = {
      classTraits: [],
      archetypes: [...archetypeMap.values()],
      archetypeFeatures: [...archetypeFeatureMap.values()],
      bookMetaMap,
      featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    };

    const featuresByClass = new Map<string, Pf1eClassFeatureEntry[]>();
    for (const cf of classFeatureMap.values()) {
      const key = `${cf.system}:${cf.className}`;
      const list = featuresByClass.get(key) ?? [];
      list.push(cf);
      featuresByClass.set(key, list);
    }

    let totalSphereClasses = 0;
    let totalSubsets = 0;
    let totalMaximalSets = 0;
    const allViolations = [];

    for (const cls of classMap.values()) {
      if (cls.system === "pf1e") continue;
      const baseFeatures = featuresByClass.get(`${cls.system}:${cls.id}`) ?? [];
      const attached = resolveClassAttachments(cls, baseFeatures, sources);
      if (attached.archetypeFeatures.length === 0) continue;

      const swapFeatures = toSwapFeatures(
        attached.archetypes,
        attached.archetypeFeatures,
        bodyByKey,
      );
      const baseIds = new Set(baseFeatures.map((f) => f.id));
      const baseNames = new Map(baseFeatures.map((f) => [f.id, f.name]));
      const baseLevels = new Map(
        baseFeatures.map((f) => [f.id, Math.min(...normalizeLevels(f.level))]),
      );
      const levelMap = new Map(
        baseFeatures.map((f) => [f.id, normalizeLevels(f.level)]),
      );
      const archetypeIds = [...new Set(swapFeatures.map((f) => f.archetypeId))];

      const report = verifyArchetypeSwapInvariants({
        classId: `${cls.system}:${cls.id}`,
        baseIds,
        baseNames,
        baseLevels,
        grantLevels: (id) => levelMap.get(id) ?? [],
        archetypeIds,
        features: swapFeatures,
        maxSubsetSize: 3,
        maxSubsets: 300,
        maxMaximalSets: 500,
      });

      totalSphereClasses += 1;
      totalSubsets += report.checkedSubsets;
      totalMaximalSets += report.checkedMaximalSets;
      expect(report.truncation.upwardClosurePairsChecked).toBeLessThanOrEqual(
        report.truncation.upwardClosurePairsTotal,
      );
      expect(report.truncation.upwardClosureThirdsChecked).toBeLessThanOrEqual(
        report.truncation.upwardClosureThirdsTotal,
      );
      allViolations.push(...report.violations);
    }

    expect(totalSphereClasses).toBeGreaterThan(25);
    expect(totalSubsets).toBeGreaterThan(500);
    expect(totalMaximalSets).toBeGreaterThan(200);
    expect(allViolations).toEqual([]);
  }, 15_000);

  it("proves symmetry, MIS, downward closure, idempotence, associativity, and commutativity across every live PF1e class in src/content/", () => {
    const { store, bodyByKey } = loadLiveCorpus();
    const classMap = store.of<Pf1eClassEntry>("class");
    const archetypeMap = store.of<Pf1eArchetypeEntry>("archetype");
    const archetypeFeatureMap =
      store.of<Pf1eArchetypeFeatureEntry>("archetype-feature");

    let totalPf1eClasses = 0;
    let totalSubsets = 0;
    let totalMaximalSets = 0;
    const allViolations = [];

    const pf1eClasses = new Set(
      [...classMap.values()]
        .filter((c) => c.system === "pf1e")
        .map((c) => c.id),
    );
    const pf1eArchetypesByClass = new Map<string, Pf1eArchetypeEntry[]>();
    for (const arc of archetypeMap.values()) {
      if (
        !pf1eClasses.has(arc.className) ||
        classMap.has(`${arc.system}:${arc.className}`)
      ) {
        continue;
      }
      const list = pf1eArchetypesByClass.get(arc.className) ?? [];
      list.push(arc);
      pf1eArchetypesByClass.set(arc.className, list);
    }

    for (const [pf1eClassId, arcs] of pf1eArchetypesByClass) {
      const arcKeySet = new Set(arcs.map((a) => `${a.system}:${a.id}`));
      const acfTarget = `${pf1eClassId}${ACF_SUFFIX}`;
      const afs = [...archetypeFeatureMap.values()].filter((af) =>
        af.isAlternateClassFeature
          ? af.archetypeId === acfTarget
          : arcKeySet.has(`${af.system}:${af.archetypeId}`),
      );
      if (afs.length === 0) continue;

      const swapFeatures = toSwapFeatures(arcs, afs, bodyByKey, true);
      const targetIds = new Set<string>();
      for (const f of swapFeatures) {
        for (const id of [...f.replaces, ...f.alters]) {
          targetIds.add(id);
        }
      }
      const baseNames = new Map([...targetIds].map((id) => [id, id]));
      const baseLevels = new Map([...targetIds].map((id) => [id, 1]));
      const archetypeIds = [...new Set(swapFeatures.map((f) => f.archetypeId))];

      const report = verifyArchetypeSwapInvariants({
        classId: `pf1e:${pf1eClassId}`,
        baseIds: targetIds,
        baseNames,
        baseLevels,
        grantLevels: () => [1],
        archetypeIds,
        features: swapFeatures,
        maxSubsetSize: 3,
        maxSubsets: 300,
        maxMaximalSets: 500,
      });

      totalPf1eClasses += 1;
      totalSubsets += report.checkedSubsets;
      totalMaximalSets += report.checkedMaximalSets;
      expect(report.truncation.upwardClosurePairsChecked).toBeLessThanOrEqual(
        report.truncation.upwardClosurePairsTotal,
      );
      expect(report.truncation.upwardClosureThirdsChecked).toBeLessThanOrEqual(
        report.truncation.upwardClosureThirdsTotal,
      );
      allViolations.push(...report.violations);
    }

    expect(totalPf1eClasses).toBeGreaterThan(50);
    expect(totalSubsets).toBeGreaterThan(500);
    expect(totalMaximalSets).toBeGreaterThan(200);
    expect(allViolations).toEqual([]);
  }, 15_000);

  it("verifies DOM invertibility, idempotence, commutativity, and associativity on live classes (Hedgewitch 6-clique, Shifter ACFs, Raveler)", () => {
    const { store, bookMetaMap, bodyByKey } = loadLiveCorpus();
    const classMap = store.of<Pf1eClassEntry>("class");
    const classFeatureMap = store.of<Pf1eClassFeatureEntry>("class-feature");
    const archetypeMap = store.of<Pf1eArchetypeEntry>("archetype");
    const archetypeFeatureMap =
      store.of<Pf1eArchetypeFeatureEntry>("archetype-feature");
    const sources = {
      classTraits: [],
      archetypes: [...archetypeMap.values()],
      archetypeFeatures: [...archetypeFeatureMap.values()],
      bookMetaMap,
      featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
    };

    const targetClasses: Array<{
      key: string;
      subsets: string[][];
    }> = [
      {
        key: "power:hedgewitch",
        subsets: [
          ["dragonblooded-mortal", "entropic-sage", "iron-mage"],
          ["martial-hedgewitch", "triple-goddess", "dragonblooded-mortal"],
        ],
      },
      {
        key: "champions:raveler",
        subsets: [["card-caster", "casting-raveler"]],
      },
      {
        key: "power:shifter",
        subsets: [
          ["shifter-enhanced-defense"],
          ["shifter-enhanced-defense", "beastmind"],
        ],
      },
    ];

    const restoreGlobals = mountDomGlobals();
    try {
      for (const { key, subsets } of targetClasses) {
        const cls = classMap.get(key);
        if (!cls) throw new Error(`Missing live class ${key}`);
        const baseFeatures = [...classFeatureMap.values()].filter(
          (cf) => cf.system === cls.system && cf.className === cls.id,
        );
        const attached = resolveClassAttachments(cls, baseFeatures, sources);
        const swapFeatures = toSwapFeatures(
          attached.archetypes,
          attached.archetypeFeatures,
          bodyByKey,
        );
        const domRoot = renderSyntheticClassDom(
          baseFeatures.map((f) => ({
            id: f.id,
            name: f.name,
            level: f.level,
          })),
          [1, 2, 3, 4, 5].map((lvl) => ({
            levelLabel: `${lvl}`,
            bab: `+${lvl}`,
            fort: `+${Math.floor(lvl / 2)}`,
            specialHtml:
              baseFeatures
                .filter((f) => normalizeLevels(f.level).includes(lvl))
                .map(
                  (f) =>
                    `<a href="#${f.id}" class="table-feature-link">${f.name}</a>`,
                )
                .join(", ") || "—",
          })),
        );
        const nameById = new Map(
          attached.archetypes.map((a) => [a.id, a.name]),
        );

        const violations = verifyArchetypeSwapDomInvariants({
          classId: key,
          root: domRoot,
          features: swapFeatures,
          archetypeName: (id) => nameById.get(id) ?? id,
          subsets,
        });
        expect(violations).toEqual([]);
      }
    } finally {
      restoreGlobals();
    }
  });

  // Cross-branch regression test: requires swap-client-engineer's archetypeSwapDom.ts
  // data-level parsing fix so single-level data-level="1" is not treated as level 99.
  it("places replacements into the lowest single-level ClassFeatureBlock slot (data-level='1' vs '5')", () => {
    const restoreGlobals = mountDomGlobals();
    try {
      const domRoot = renderSyntheticClassDom(
        [
          { id: "low-lvl", name: "Low Feature", level: 1 },
          { id: "high-lvl", name: "High Feature", level: 5 },
        ],
        [
          {
            levelLabel: "1st",
            bab: "+1",
            fort: "+2",
            specialHtml:
              '<a href="#low-lvl" class="table-feature-link">Low Feature</a>',
          },
          {
            levelLabel: "5th",
            bab: "+5",
            fort: "+4",
            specialHtml:
              '<a href="#high-lvl" class="table-feature-link">High Feature</a>',
          },
        ],
      );
      expect(
        domRoot.querySelector("#low-lvl")?.getAttribute("data-level"),
      ).toBe("1");
      expect(
        domRoot.querySelector("#high-lvl")?.getAttribute("data-level"),
      ).toBe("5");

      const features: Array<SwapFeature & { html: string }> = [
        {
          featureId: "rep-both",
          name: "Combined Replacement",
          archetypeId: "arc-x",
          level: 1,
          // Higher level intentionally listed first so tie-at-99 picks the wrong slot.
          replaces: ["high-lvl", "low-lvl"],
          alters: [],
          mutuallyExclusive: true,
          classOverrides: {},
          html: "<p>Replaces both low and high features.</p>",
        },
      ];

      const violations = verifyArchetypeSwapDomInvariants({
        classId: "single-level-slot-priority",
        root: domRoot,
        features,
        archetypeName: (id) => id.toUpperCase(),
        subsets: [["arc-x"]],
      });
      expect(violations).toEqual([]);
    } finally {
      restoreGlobals();
    }
  });

  // Cross-branch regression test: requires swap-client-engineer's archetypeSwap.ts
  // isExclusiveClaim fix so mutuallyExclusive: false stays non-exclusive even when
  // nonExclusiveTargets is populated.
  it("keeps mutuallyExclusive: false non-exclusive even when nonExclusiveTargets is non-empty", () => {
    const baseIds = new Set(["shared-feature", "other-feature"]);
    const baseNames = new Map([
      ["shared-feature", "Shared Feature"],
      ["other-feature", "Other Feature"],
    ]);
    const baseLevels = new Map([
      ["shared-feature", 1],
      ["other-feature", 2],
    ]);
    const features: Array<SwapFeature & { html: string }> = [
      {
        featureId: "arc-1-shared",
        name: "Arc 1 Shared",
        archetypeId: "arc-1",
        level: 1,
        replaces: [],
        alters: ["shared-feature"],
        mutuallyExclusive: false,
        nonExclusiveTargets: ["other-feature"],
        classOverrides: {},
        html: "<p>Non-exclusive alteration.</p>",
      },
      {
        featureId: "arc-2-shared",
        name: "Arc 2 Shared",
        archetypeId: "arc-2",
        level: 1,
        replaces: [],
        alters: ["shared-feature"],
        mutuallyExclusive: true,
        classOverrides: {},
        html: "<p>Exclusive alteration.</p>",
      },
    ];

    const report = verifyArchetypeSwapInvariants({
      classId: "non-exclusive-precedence",
      baseIds,
      baseNames,
      baseLevels,
      grantLevels: () => [1],
      archetypeIds: ["arc-1", "arc-2"],
      features,
      maxSubsetSize: 2,
    });

    expect(report.violations).toEqual([]);
    expect(report.checkedMaximalSets).toBe(1);
    expect(report.truncation.anyTruncated).toBe(false);
  });
});
