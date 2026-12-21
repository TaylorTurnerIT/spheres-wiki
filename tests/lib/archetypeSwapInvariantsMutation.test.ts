import { levelLabel } from "@spheres-wiki/core/lib/levelLabel";
import type {
  SwapFeature,
  SwapPlan,
} from "@spheres-wiki/pf1e/lib/archetypeSwap";
import {
  type SwapInvariantInput,
  verifyArchetypeSwapDomInvariants,
  verifyArchetypeSwapInvariants,
} from "@spheres-wiki/pf1e/lib/archetypeSwapInvariants";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

interface SwapFaults {
  isArchetypeCompatible?: (
    orig: typeof import("../../packages/pf1e/src/lib/archetypeSwap").isArchetypeCompatible,
    candidateId: string,
    selectedIds: readonly string[],
    features: readonly SwapFeature[],
    baseNames?: ReadonlyMap<string, string>,
  ) => boolean;
  findArchetypeConflict?: (
    orig: typeof import("../../packages/pf1e/src/lib/archetypeSwap").findArchetypeConflict,
    features: readonly SwapFeature[],
    baseNames?: ReadonlyMap<string, string>,
  ) => ReturnType<
    typeof import("../../packages/pf1e/src/lib/archetypeSwap").findArchetypeConflict
  >;
  planArchetypeSwap?: (
    orig: typeof import("../../packages/pf1e/src/lib/archetypeSwap").planArchetypeSwap,
    baseIds: ReadonlySet<string>,
    features: readonly SwapFeature[],
    kept?: ReadonlySet<string>,
    baseLevels?: ReadonlyMap<string, number>,
  ) => SwapPlan<SwapFeature>;
}

interface DomFaults {
  applyArchetypeSwap?: (
    orig: typeof import("../../packages/pf1e/src/lib/archetypeSwapDom").applyArchetypeSwap,
    root: ParentNode,
    features: readonly import("../../packages/pf1e/src/lib/archetypeSwapDom").RenderedSwapFeature[],
    archetypeName: (id: string) => string,
  ) => void;
  snapshotClassPage?: (
    orig: typeof import("../../packages/pf1e/src/lib/archetypeSwapDom").snapshotClassPage,
    root: ParentNode,
  ) => () => void;
}

const faultState = vi.hoisted<{ swap: SwapFaults; dom: DomFaults }>(() => ({
  swap: {},
  dom: {},
}));

vi.mock("../../packages/pf1e/src/lib/archetypeSwap", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../packages/pf1e/src/lib/archetypeSwap")
    >();
  return {
    ...actual,
    isArchetypeCompatible: (
      candidateId: string,
      selectedIds: readonly string[],
      features: readonly SwapFeature[],
      baseNames?: ReadonlyMap<string, string>,
    ) =>
      faultState.swap.isArchetypeCompatible
        ? faultState.swap.isArchetypeCompatible(
            actual.isArchetypeCompatible,
            candidateId,
            selectedIds,
            features,
            baseNames,
          )
        : actual.isArchetypeCompatible(
            candidateId,
            selectedIds,
            features,
            baseNames,
          ),
    findArchetypeConflict: (
      features: readonly SwapFeature[],
      baseNames?: ReadonlyMap<string, string>,
    ) =>
      faultState.swap.findArchetypeConflict
        ? faultState.swap.findArchetypeConflict(
            actual.findArchetypeConflict,
            features,
            baseNames,
          )
        : actual.findArchetypeConflict(features, baseNames),
    planArchetypeSwap: <F extends SwapFeature>(
      baseIds: ReadonlySet<string>,
      features: readonly F[],
      kept?: ReadonlySet<string>,
      baseLevels?: ReadonlyMap<string, number>,
    ): SwapPlan<F> =>
      faultState.swap.planArchetypeSwap
        ? (faultState.swap.planArchetypeSwap(
            actual.planArchetypeSwap,
            baseIds,
            features,
            kept,
            baseLevels,
          ) as SwapPlan<F>)
        : actual.planArchetypeSwap(baseIds, features, kept, baseLevels),
  };
});

vi.mock(
  "../../packages/pf1e/src/lib/archetypeSwapDom",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../packages/pf1e/src/lib/archetypeSwapDom")
      >();
    return {
      ...actual,
      applyArchetypeSwap: (
        root: ParentNode,
        features: readonly import("../../packages/pf1e/src/lib/archetypeSwapDom").RenderedSwapFeature[],
        archetypeName: (id: string) => string,
      ) =>
        faultState.dom.applyArchetypeSwap
          ? faultState.dom.applyArchetypeSwap(
              actual.applyArchetypeSwap,
              root,
              features,
              archetypeName,
            )
          : actual.applyArchetypeSwap(root, features, archetypeName),
      snapshotClassPage: (root: ParentNode) =>
        faultState.dom.snapshotClassPage
          ? faultState.dom.snapshotClassPage(actual.snapshotClassPage, root)
          : actual.snapshotClassPage(root),
    };
  },
);

type FullFeature = SwapFeature & { html: string };

function makeFeature(
  featureId: string,
  archetypeId: string,
  overrides: Partial<FullFeature> = {},
): FullFeature {
  return {
    featureId,
    name: featureId,
    archetypeId,
    level: 1,
    replaces: [],
    alters: [],
    mutuallyExclusive: true,
    classOverrides: {},
    html: `<p>${featureId} rules.</p>`,
    ...overrides,
  };
}

function makeTripletInput(
  archetypeIds: readonly string[] = ["arc-a", "arc-b", "arc-c"],
): SwapInvariantInput {
  const baseIds = new Set(["f1", "f2", "f3", "f4"]);
  return {
    classId: "mutation-class",
    baseIds,
    baseNames: new Map([...baseIds].map((id) => [id, id.toUpperCase()])),
    baseLevels: new Map([
      ["f1", 1],
      ["f2", 2],
      ["f3", 3],
      ["f4", 4],
    ]),
    grantLevels: (id) => [Number(id.slice(1)) || 1],
    archetypeIds,
    features: [
      makeFeature("feat-a", "arc-a", { level: 1, replaces: ["f1"] }),
      makeFeature("feat-b", "arc-b", { level: 2, replaces: ["f2"] }),
      makeFeature("feat-c", "arc-c", { level: 3, replaces: ["f3"] }),
      makeFeature("feat-d", "arc-d", { level: 4, alters: ["f4"] }),
    ],
    maxSubsetSize: 3,
  };
}

function mountDom(): { root: HTMLElement; cleanup: () => void } {
  const win = new Window({ url: "https://spheres.wiki/" });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", win.document);
  vi.stubGlobal("Element", win.Element);
  vi.stubGlobal("HTMLElement", win.HTMLElement);
  vi.stubGlobal("Node", win.Node);

  const features: Array<{
    id: string;
    name: string;
    level: number | number[];
  }> = [
    { id: "f1", name: "F1", level: 1 },
    { id: "f2", name: "F2", level: 2 },
    { id: "f3", name: "F3", level: 3 },
    { id: "f4", name: "F4", level: [4, 6] },
  ];
  const root = win.document.createElement("div");
  root.innerHTML = `
    <span id="class-val-hitDie">10</span>
    <nav class="sphere-mobile-toc-body">${features
      .map(
        (f) =>
          `<div><a href="#${f.id}" class="sphere-mobile-toc-link">${f.name}</a></div>`,
      )
      .join("")}</nav>
    <table class="class-progression-table">
      <thead><tr><th>Level</th><th>Special</th></tr></thead>
      <tbody>${[1, 2, 3, 4, 6]
        .map((lvl) => {
          const atLvl = features.filter((f) =>
            Array.isArray(f.level) ? f.level.includes(lvl) : f.level === lvl,
          );
          return `<tr><td>${lvl}</td><td>${atLvl
            .map(
              (f) =>
                `<a href="#${f.id}" class="table-feature-link">${f.name}</a>`,
            )
            .join(", ")}</td></tr>`;
        })
        .join("")}</tbody>
    </table>
    <main>${features
      .map(
        (f) =>
          `<div class="class-feature" id="${f.id}" data-name="${f.name}" data-level='${JSON.stringify(f.level)}' data-astro-cid-x><h2 class="class-feature-heading" data-astro-cid-x><span><a class="class-feature-name-link" href="#${f.id}">${f.name}</a> <span class="class-feature-sep">|</span><span class="class-feature-level"> ${levelLabel(f.level)}</span></span><span class="talent-source">Core</span></h2><div class="entry-description"><p>Base ${f.name}.</p></div></div>`,
      )
      .join("")}</main>
    <ul class="toc-list">${features
      .map(
        (f) =>
          `<li class="toc-category" data-toc-section="${f.id}"><a href="#${f.id}" class="toc-cat-link"><span>${f.name}</span><span class="toc-cat-level">${Array.isArray(f.level) ? f.level[0] : f.level}th</span></a></li>`,
      )
      .join("")}</ul>
  `;
  return {
    root,
    cleanup: () => {
      vi.unstubAllGlobals();
      win.close();
    },
  };
}

function kinds(violations: readonly { readonly kind: string }[]): Set<string> {
  return new Set(violations.map((v) => v.kind));
}

function setHitDie(root: ParentNode, value: string): void {
  const el = root.querySelector("#class-val-hitDie");
  if (el) el.textContent = value;
}

afterEach(() => {
  faultState.swap = {};
  faultState.dom = {};
});

describe("archetypeSwapInvariants mutation counterexamples", () => {
  it("detects reflexivity-violation for empty, self, and internal conflicts", () => {
    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) =>
      cand === "arc-a" && sel.length === 0
        ? false
        : orig(cand, sel, feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("reflexivity-violation");

    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) =>
      cand === "arc-b" && sel.length === 1 && sel[0] === "arc-b"
        ? false
        : orig(cand, sel, feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("reflexivity-violation");

    faultState.swap.findArchetypeConflict = (orig, feats, names) =>
      feats.length === 1 && feats[0].archetypeId === "arc-c"
        ? { kind: "replace", target: "f3", first: "arc-c", second: "arc-c" }
        : orig(feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("reflexivity-violation");
  });

  it("detects compatibility-asymmetry and conflict-graph-asymmetry", () => {
    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) =>
      cand === "arc-a" && sel.length === 1 && sel[0] === "arc-b"
        ? false
        : orig(cand, sel, feats, names);
    const asymKinds = kinds(
      verifyArchetypeSwapInvariants(makeTripletInput()).violations,
    );
    expect(asymKinds).toContain("compatibility-asymmetry");
    expect(asymKinds).toContain("conflict-graph-asymmetry");

    faultState.swap = {};
    faultState.swap.findArchetypeConflict = (orig, feats, names) => {
      const ids = feats.map((f) => f.archetypeId);
      if (ids.length === 2 && ids[0] === "arc-a" && ids[1] === "arc-b") {
        return {
          kind: "replace-alter",
          target: "f1",
          first: "arc-a",
          second: "arc-b",
        };
      }
      if (ids.length === 2 && ids[0] === "arc-b" && ids[1] === "arc-a") {
        return {
          kind: "replace",
          target: "f1",
          first: "arc-b",
          second: "arc-a",
        };
      }
      return orig(feats, names);
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("conflict-graph-asymmetry");
  });

  it("detects pairwise-false-negative and upward-conflict-violation", () => {
    faultState.swap.findArchetypeConflict = (orig, feats, names) => {
      const ids = new Set(feats.map((f) => f.archetypeId));
      if (
        ids.size === 3 &&
        ids.has("arc-a") &&
        ids.has("arc-b") &&
        ids.has("arc-c")
      ) {
        return { kind: "alter", target: "f1", first: "arc-a", second: "arc-c" };
      }
      return orig(feats, names);
    };
    const pfnKinds = kinds(
      verifyArchetypeSwapInvariants(makeTripletInput()).violations,
    );
    expect(pfnKinds).toContain("pairwise-false-negative");
    expect(pfnKinds).toContain("maximal-set-unsound");

    faultState.swap = {};
    const input: SwapInvariantInput = {
      ...makeTripletInput(),
      features: [
        makeFeature("feat-a", "arc-a", { level: 1, replaces: ["f1"] }),
        makeFeature("feat-b", "arc-b", { level: 1, replaces: ["f1"] }),
        makeFeature("feat-c", "arc-c", { level: 3, replaces: ["f3"] }),
      ],
    };
    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) => {
      const selSet = new Set(sel);
      if (cand === "arc-a" && selSet.has("arc-b") && selSet.has("arc-c")) {
        return true;
      }
      return orig(cand, sel, feats, names);
    };
    expect(kinds(verifyArchetypeSwapInvariants(input).violations)).toContain(
      "upward-conflict-violation",
    );
  });

  it("detects maximal-set-unsound, maximal-set-incomplete, and downward-closure-violation for cliques <= 3", () => {
    // Size 3 MIS is inside subsetKeys (maxSubsetSize: 3) — previously skipped!
    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) =>
      cand === "arc-a" &&
      sel.length === 2 &&
      sel.includes("arc-b") &&
      sel.includes("arc-c")
        ? false
        : orig(cand, sel, feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("maximal-set-unsound");

    // Joint conflict on size-3 MIS directly triggers maximal-set-unsound.
    faultState.swap = {};
    faultState.swap.findArchetypeConflict = (orig, feats, names) =>
      feats.length === 3
        ? {
            kind: "override",
            target: "hitDie",
            first: "arc-a",
            second: "arc-b",
          }
        : orig(feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("maximal-set-unsound");

    // Downward closure violation on a size-2 proper subset of size-3 MIS.
    faultState.swap = {};
    let sawFullTriplet = false;
    faultState.swap.findArchetypeConflict = (orig, feats, names) => {
      const ids = new Set(feats.map((f) => f.archetypeId));
      if (ids.size === 3) {
        sawFullTriplet = true;
      }
      if (
        sawFullTriplet &&
        ids.size === 2 &&
        ids.has("arc-a") &&
        ids.has("arc-b")
      ) {
        return {
          kind: "replace",
          target: "f1",
          first: "arc-a",
          second: "arc-b",
        };
      }
      return orig(feats, names);
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("downward-closure-violation");

    // Maximal-set-incomplete on size-2 MIS when outsider is compatible with MIS.
    faultState.swap = {};
    const incompleteInput: SwapInvariantInput = {
      ...makeTripletInput(),
      features: [
        makeFeature("feat-a", "arc-a", { level: 1, replaces: ["f1"] }),
        makeFeature("feat-b", "arc-b", { level: 2, replaces: ["f2"] }),
        makeFeature("feat-c", "arc-c", { level: 2, replaces: ["f2"] }),
      ],
    };
    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) =>
      cand === "arc-c" && sel.length === 2 && sel.includes("arc-a")
        ? true
        : orig(cand, sel, feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(incompleteInput).violations),
    ).toContain("maximal-set-incomplete");
  });

  it("detects maximal-set-unsound and downward-closure-violation for cliques > 3", () => {
    const fourArcInput = makeTripletInput(["arc-a", "arc-b", "arc-c", "arc-d"]);
    faultState.swap.isArchetypeCompatible = (orig, cand, sel, feats, names) =>
      cand === "arc-d" && sel.length === 3
        ? false
        : orig(cand, sel, feats, names);
    expect(
      kinds(verifyArchetypeSwapInvariants(fourArcInput).violations),
    ).toContain("maximal-set-unsound");

    faultState.swap = {};
    let sawFullQuad = false;
    faultState.swap.findArchetypeConflict = (orig, feats, names) => {
      const ids = new Set(feats.map((f) => f.archetypeId));
      if (ids.size === 4) {
        sawFullQuad = true;
      }
      if (
        sawFullQuad &&
        ids.size === 2 &&
        ids.has("arc-a") &&
        ids.has("arc-b")
      ) {
        return {
          kind: "replace",
          target: "f1",
          first: "arc-a",
          second: "arc-b",
        };
      }
      return orig(feats, names);
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(fourArcInput).violations),
    ).toContain("downward-closure-violation");
  });

  it("detects duplicate-slot-claim, base-partition-violation, dangling-alteration-host, and feature-visibility-violation", () => {
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      if (feats.length >= 2) {
        return {
          ...plan,
          cards: plan.cards.map((c) => ({ ...c, slot: "f1" })),
        };
      }
      return plan;
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("duplicate-slot-claim");

    // Overlap: base feature both in kept/slot and hidden.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      return { ...plan, hidden: [...plan.hidden, "f1"] };
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("base-partition-violation");

    // Vanished replaced feature.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      if (plan.replaced.has("f1")) {
        return {
          ...plan,
          cards: plan.cards.map((c) =>
            c.slot === "f1" ? { ...c, slot: null } : c,
          ),
          hidden: plan.hidden.filter((id) => id !== "f1"),
          kept: new Set([...plan.kept].filter((id) => id !== "f1")),
        };
      }
      return plan;
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("base-partition-violation");

    // Dangling alteration host.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      if (feats.length > 0) {
        return {
          ...plan,
          alterations: [
            {
              feature: feats[0],
              targetId: "f1",
              hostId: "missing-host",
              reference: false,
            },
          ],
        };
      }
      return plan;
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("dangling-alteration-host");

    // Missing selected feature visibility.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      return { ...plan, cards: [] };
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("feature-visibility-violation");
  });

  it("detects idempotence-violation, permutation-non-invariance, and real associativity-violation", () => {
    // Idempotence: duplicating features changes plan.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      if (feats.length === 2 && feats[0].featureId === feats[1].featureId) {
        return { ...plan, hidden: [...plan.hidden, "f4"] };
      }
      return plan;
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("idempotence-violation");

    // Permutation non-invariance: reversing input order changes plan.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const plan = orig(baseIds, feats, kept, levels);
      if (feats.length >= 2 && feats[0].archetypeId > feats[1].archetypeId) {
        return { ...plan, hidden: [...plan.hidden, "f4"] };
      }
      return plan;
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("permutation-non-invariance");

    // Real staged associativity violation: intermediate plan(A+B) drops feature B,
    // which vacuous array flattening could never detect.
    faultState.swap.planArchetypeSwap = (
      orig,
      baseIds,
      feats,
      kept,
      levels,
    ) => {
      const ids = feats.map((f) => f.archetypeId);
      if (ids.length === 2 && ids[0] === "arc-a" && ids[1] === "arc-b") {
        const plan = orig(baseIds, feats, kept, levels);
        return {
          ...plan,
          cards: plan.cards.filter((c) => c.feature.archetypeId !== "arc-b"),
        };
      }
      return orig(baseIds, feats, kept, levels);
    };
    expect(
      kinds(verifyArchetypeSwapInvariants(makeTripletInput()).violations),
    ).toContain("associativity-violation");
  });

  it("detects every DOM invariant violation kind including non-vacuous associativity and slot placement", () => {
    const features = [
      makeFeature("feat-a", "arc-a", { level: 1, replaces: ["f1"] }),
      makeFeature("feat-b", "arc-b", { level: 2, replaces: ["f2"] }),
      makeFeature("feat-c", "arc-c", { level: 3, replaces: ["f3"] }),
    ];

    // 1. dom-invertibility-violation (leaked artifact after restore)
    let env = mountDom();
    try {
      faultState.dom.snapshotClassPage = (orig, root) => {
        const restore = orig(root);
        return () => {
          restore();
          const leak = document.createElement("div");
          leak.className = "dynamic-archetype-feature";
          root.append(leak);
        };
      };
      const v = verifyArchetypeSwapDomInvariants({
        classId: "dom-leak",
        root: env.root,
        features,
        archetypeName: (id) => id,
        subsets: [["arc-a"]],
      });
      expect(kinds(v)).toContain("dom-invertibility-violation");
    } finally {
      env.cleanup();
    }

    // 2. dom-idempotence-violation
    faultState.dom = {};
    env = mountDom();
    try {
      let calls = 0;
      faultState.dom.applyArchetypeSwap = (orig, root, feats, name) => {
        orig(root, feats, name);
        calls += 1;
        if (calls === 2) {
          setHitDie(root, "99");
        }
      };
      const v = verifyArchetypeSwapDomInvariants({
        classId: "dom-idem",
        root: env.root,
        features,
        archetypeName: (id) => id,
        subsets: [["arc-a"]],
      });
      expect(kinds(v)).toContain("dom-idempotence-violation");
    } finally {
      env.cleanup();
    }

    // 3. dom-permutation-non-invariance
    faultState.dom = {};
    env = mountDom();
    try {
      faultState.dom.applyArchetypeSwap = (orig, root, feats, name) => {
        orig(root, feats, name);
        if (feats.length === 2 && feats[0].archetypeId === "arc-b") {
          setHitDie(root, "12");
        }
      };
      const v = verifyArchetypeSwapDomInvariants({
        classId: "dom-perm",
        root: env.root,
        features,
        archetypeName: (id) => id,
        subsets: [["arc-a", "arc-b"]],
      });
      expect(kinds(v)).toContain("dom-permutation-non-invariance");
    } finally {
      env.cleanup();
    }

    // 4. dom-associativity-violation (fails only on plan-grouped (A+B)+C call)
    faultState.dom = {};
    faultState.swap = {};
    env = mountDom();
    try {
      let applyCalls = 0;
      faultState.dom.applyArchetypeSwap = (orig, root, feats, name) => {
        orig(root, feats, name);
        applyCalls += 1;
        // Apply call order for 3-element subset:
        // 1=first, 2=idem, 3=dup, 4..8=5 perms, 9=A, 10=AB, 11=leftSeq(ABC)
        if (applyCalls === 11) {
          setHitDie(root, "8");
        }
      };
      const v = verifyArchetypeSwapDomInvariants({
        classId: "dom-assoc",
        root: env.root,
        features,
        archetypeName: (id) => id,
        subsets: [["arc-a", "arc-b", "arc-c"]],
      });
      expect(kinds(v)).toContain("dom-associativity-violation");
    } finally {
      env.cleanup();
    }

    // 5. dom-slot-placement-violation (wrong base slot replaced)
    faultState.dom = {};
    env = mountDom();
    try {
      faultState.dom.applyArchetypeSwap = (orig, root, feats, name) => {
        orig(root, feats, name);
        const slot = root.querySelector("#feat-a");
        if (slot) slot.id = "wrong-slot";
      };
      const v = verifyArchetypeSwapDomInvariants({
        classId: "dom-slot",
        root: env.root,
        features,
        archetypeName: (id) => id,
        subsets: [["arc-a"]],
      });
      expect(kinds(v)).toContain("dom-slot-placement-violation");
    } finally {
      env.cleanup();
    }
  });

  it("reports truncation accurately with exact zero-off-by-one boundaries across all sampling axes", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    const baseIds = new Set(["s1"]);
    const baseInput: SwapInvariantInput = {
      classId: "truncation-class",
      baseIds,
      baseNames: new Map([["s1", "Slot 1"]]),
      baseLevels: new Map([["s1", 1]]),
      grantLevels: () => [1],
      archetypeIds: ids,
      features: ids.map((id) =>
        makeFeature(`f-${id}`, id, { level: 1, replaces: ["s1"] }),
      ),
      maxSubsetSize: 3,
      maxSubsets: 7,
      maxMaximalSets: 7,
      maxUpwardClosurePairs: 21,
      maxUpwardClosureThirds: 7,
    };

    // Exact limits: NOT truncated.
    const exactReport = verifyArchetypeSwapInvariants(baseInput);
    expect(exactReport.truncation).toEqual({
      upwardClosurePairsTotal: 21,
      upwardClosurePairsChecked: 21,
      upwardClosureThirdsTotal: 7,
      upwardClosureThirdsChecked: 7,
      upwardClosureTruncated: false,
      subsetsTruncated: false,
      maximalSetsTruncated: false,
      downwardClosureSampledCliques: 0,
      anyTruncated: false,
    });

    // Tight caps: every cap reports truncation explicitly.
    const truncatedReport = verifyArchetypeSwapInvariants({
      ...baseInput,
      maxSubsets: 3,
      maxMaximalSets: 4,
      maxUpwardClosurePairs: 5,
      maxUpwardClosureThirds: 3,
    });
    expect(truncatedReport.truncation).toEqual({
      upwardClosurePairsTotal: 21,
      upwardClosurePairsChecked: 5,
      upwardClosureThirdsTotal: 7,
      upwardClosureThirdsChecked: 3,
      upwardClosureTruncated: true,
      subsetsTruncated: true,
      maximalSetsTruncated: true,
      downwardClosureSampledCliques: 0,
      anyTruncated: true,
    });

    // Clique of size 7 (> 6): downward closure sampling is reported.
    const sevenClique = verifyArchetypeSwapInvariants({
      classId: "seven-clique",
      baseIds: new Set(ids.map((id) => `b-${id}`)),
      baseNames: new Map(ids.map((id) => [`b-${id}`, `Base ${id}`])),
      baseLevels: new Map(ids.map((id, idx) => [`b-${id}`, idx + 1])),
      grantLevels: () => [1],
      archetypeIds: ids,
      features: ids.map((id, idx) =>
        makeFeature(`f-${id}`, id, { level: idx + 1, replaces: [`b-${id}`] }),
      ),
      maxSubsetSize: 2,
      maxSubsets: 100,
      maxMaximalSets: 10,
    });
    expect(sevenClique.truncation.downwardClosureSampledCliques).toBe(1);
    expect(sevenClique.truncation.anyTruncated).toBe(true);
    expect(sevenClique.violations).toEqual([]);
  });
});
