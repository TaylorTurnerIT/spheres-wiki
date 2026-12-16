import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import type { SwapFeature } from "../../src/pf1e/lib/archetypeSwap";
import { verifyArchetypeSwapInvariants } from "../../src/pf1e/lib/archetypeSwapInvariants";
import { inferFromPath } from "../../src/spheres/lib/inferFromPath";

const CONTENT_DIR = path.resolve(process.cwd(), "src/content");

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

function parseFrontmatter(filePath: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const raw = readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  return {
    data: (parseYaml(match[1]) as Record<string, unknown>) ?? {},
    body: match[2] ?? "",
  };
}

function normalizeLevels(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    const nums = raw.map(Number).filter(Number.isFinite);
    return nums.length > 0 ? nums : [1];
  }
  const single = Number(raw);
  return Number.isFinite(single) ? [single] : [1];
}

function toStringList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map(String) : [];
}

interface PendingArchetypeFeature {
  bookSlug: string;
  data: Record<string, unknown>;
  body: string;
  inferred: ReturnType<typeof inferFromPath>;
}

function toOptionalStringList(raw: unknown): string[] | undefined {
  return Array.isArray(raw) ? toStringList(raw) : undefined;
}

function toClassOverrides(raw: unknown): Record<string, string> {
  return raw && typeof raw === "object" ? (raw as Record<string, string>) : {};
}

function buildPendingSwapFeature(
  entry: PendingArchetypeFeature,
  archetypeClassByKey: ReadonlyMap<string, string>,
  archetypeClassById: ReadonlyMap<string, string>,
): { className: string; feature: SwapFeature & { html: string } } | null {
  const { bookSlug, data, body, inferred } = entry;
  const id = String(data.id ?? inferred.id ?? "");
  const rawArchetypeId = String(data.archetypeId ?? "");
  const className = String(
    data.className ??
      inferred.className ??
      archetypeClassByKey.get(`${bookSlug}:${rawArchetypeId}`) ??
      archetypeClassById.get(rawArchetypeId) ??
      "",
  );
  if (!id || !className || !rawArchetypeId) return null;
  const levels = normalizeLevels(data.level);
  return {
    className,
    feature: {
      featureId: `${bookSlug}:${id}`,
      name: String(data.name ?? id),
      archetypeId: `${bookSlug}:${rawArchetypeId}`,
      level: levels.length === 1 ? levels[0] : levels,
      replaces: toStringList(data.replaces),
      alters: toStringList(data.alters),
      mutuallyExclusive: data.mutuallyExclusive !== false,
      nonExclusiveTargets: toOptionalStringList(data.nonExclusiveTargets),
      compatibleWith: toOptionalStringList(data.compatibleWith),
      classOverrides: toClassOverrides(data.classOverrides),
      html: body,
    },
  };
}

function appendToMap<T>(map: Map<string, T[]>, key: string, item: T): void {
  const list = map.get(key) ?? [];
  list.push(item);
  map.set(key, list);
}

function loadLiveClassCorpus() {
  const classFeaturesByClass = new Map<
    string,
    Array<{ id: string; name: string; levels: number[] }>
  >();
  const archetypeClassByKey = new Map<string, string>();
  const archetypeClassById = new Map<string, string>();
  const archetypeFeaturesByClass = new Map<
    string,
    Array<SwapFeature & { html: string }>
  >();
  const pending: PendingArchetypeFeature[] = [];

  for (const filePath of listMarkdownFiles(CONTENT_DIR)) {
    const rel = path.relative(CONTENT_DIR, filePath).replaceAll("\\", "/");
    const [bookSlug, ...rest] = rel.split("/");
    const inferred = inferFromPath(rest.join("/"));
    if (
      inferred.type !== "class-feature" &&
      inferred.type !== "archetype" &&
      inferred.type !== "archetype-feature"
    ) {
      continue;
    }
    const { data, body } = parseFrontmatter(filePath);
    const id = String(data.id ?? inferred.id ?? "");
    if (!id) continue;
    const className = String(data.className ?? inferred.className ?? "");

    if (inferred.type === "class-feature") {
      if (!className) continue;
      appendToMap(classFeaturesByClass, className, {
        id,
        name: String(data.name ?? id),
        levels: normalizeLevels(data.level),
      });
    } else if (inferred.type === "archetype") {
      if (!className) continue;
      archetypeClassByKey.set(`${bookSlug}:${id}`, className);
      archetypeClassById.set(id, className);
    } else {
      pending.push({ bookSlug, data, body, inferred });
    }
  }

  for (const entry of pending) {
    const built = buildPendingSwapFeature(
      entry,
      archetypeClassByKey,
      archetypeClassById,
    );
    if (built) {
      appendToMap(archetypeFeaturesByClass, built.className, built.feature);
    }
  }

  return { classFeaturesByClass, archetypeFeaturesByClass };
}

describe("PF1e archetype swap formal invariants (#279)", () => {
  it("verifies symmetry, conflict-free subsets, slot uniqueness, feature conservation, and permutation invariance on synthetic classes", () => {
    const baseIds = new Set(["bonus-feat", "sneak-attack", "evasion"]);
    const baseNames = new Map([
      ["bonus-feat", "Bonus Feat"],
      ["sneak-attack", "Sneak Attack"],
      ["evasion", "Evasion"],
    ]);
    const baseLevels = new Map([
      ["bonus-feat", 2],
      ["sneak-attack", 1],
      ["evasion", 2],
    ]);
    const grantLevels = (id: string) =>
      id === "bonus-feat" ? [2, 4, 8] : id === "sneak-attack" ? [1, 3, 5] : [2];

    const features: Array<SwapFeature & { html: string }> = [
      {
        featureId: "a-feat-4",
        name: "Arc A 4th",
        archetypeId: "arc-a",
        level: 4,
        replaces: ["bonus-feat"],
        alters: [],
        mutuallyExclusive: true,
        classOverrides: {},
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
        classOverrides: {},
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
        classOverrides: {},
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
    ];

    const report = verifyArchetypeSwapInvariants({
      classId: "synthetic-rogue",
      baseIds,
      baseNames,
      baseLevels,
      grantLevels,
      archetypeIds: ["arc-a", "arc-b", "arc-c", "arc-d"],
      features,
    });

    expect(report.checkedPairs).toBe(6);
    expect(report.checkedSubsets).toBeGreaterThanOrEqual(7);
    expect(report.violations).toEqual([]);
  });

  it("proves all swap invariants across every live class and archetype in src/content/", () => {
    const { classFeaturesByClass, archetypeFeaturesByClass } =
      loadLiveClassCorpus();
    let totalClasses = 0;
    let totalSubsets = 0;
    const allViolations = [];

    for (const [classId, features] of archetypeFeaturesByClass) {
      const baseFeatures = classFeaturesByClass.get(classId) ?? [];
      if (baseFeatures.length === 0) continue;
      const baseIds = new Set(baseFeatures.map((f) => f.id));
      const baseNames = new Map(baseFeatures.map((f) => [f.id, f.name]));
      const baseLevels = new Map(
        baseFeatures.map((f) => [f.id, Math.min(...f.levels)]),
      );
      const levelMap = new Map(baseFeatures.map((f) => [f.id, f.levels]));
      const archetypeIds = [...new Set(features.map((f) => f.archetypeId))];

      const report = verifyArchetypeSwapInvariants({
        classId,
        baseIds,
        baseNames,
        baseLevels,
        grantLevels: (id) => levelMap.get(id) ?? [],
        archetypeIds,
        features,
        maxSubsetSize: 3,
        maxSubsets: 150,
      });

      totalClasses += 1;
      totalSubsets += report.checkedSubsets;
      allViolations.push(...report.violations);
    }

    expect(totalClasses).toBeGreaterThan(20);
    expect(totalSubsets).toBeGreaterThan(250);
    expect(allViolations).toEqual([]);
  });
});
