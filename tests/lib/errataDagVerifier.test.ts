import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { contentEntryKey } from "@spheres-wiki/core/lib/entryKey";
import {
  applySinglePatch,
  comparePatchRecords,
  type PatchApplyResult,
  type PatchableEntry,
  type PatchRecord,
  patchModifiedFields,
  verifyErrataDag,
} from "@spheres-wiki/core/lib/errataDagVerifier";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  buildSpheresEntryStore,
  type SpheresEntryStore,
} from "@/spheres/entryStore";
import {
  assignSystemUniqueIds,
  type IdentityRecord,
} from "@/spheres/lib/entryIdentity";
import { inferFromPath } from "@/spheres/lib/inferFromPath";
import type { AnyEntry, TalentEntry } from "@/spheres/types";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");

function talent(
  overrides: Partial<TalentEntry> & {
    id: string;
    sourceBook: string;
  },
): TalentEntry {
  return {
    type: "talent",
    system: "power",
    sphere: "destruction",
    name: overrides.id,
    tier: "basic",
    tags: [],
    ...overrides,
  };
}

function recordOf(
  entry: PatchableEntry,
  publishedDate: string,
  sourceIndex = 0,
): PatchRecord {
  return {
    sourceBook: entry.sourceBook,
    publishedDate,
    sourceIndex,
    entry,
  };
}

function toApplyResult(store: SpheresEntryStore): PatchApplyResult {
  const resolvedEntries = new Map<string, PatchableEntry>();
  for (const type of store.types()) {
    for (const entry of store.values(type)) {
      const key = contentEntryKey(entry.type, entry.system, entry.id);
      resolvedEntries.set(key, entry as unknown as PatchableEntry);
    }
  }
  return {
    resolvedEntries,
    entrySourceBook: store.entrySourceBook,
    entryPatchSourceBooks: store.entryPatchSourceBooks,
  };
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
  return out.sort();
}

function parseFrontmatter(filePath: string): Record<string, unknown> {
  const raw = readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  return (parseYaml(match[1]) as Record<string, unknown>) ?? {};
}

describe("Errata / Patch DAG Verifier (#281)", () => {
  it("proves all five invariants on a valid chronological multi-patch chain and matches buildSpheresEntryStore", () => {
    const base = talent({
      id: "energy-blade",
      name: "Energy Blade",
      sourceBook: "book-base",
      tier: "basic",
      tags: ["blast-shape"],
    });
    const patch1 = {
      type: "talent" as const,
      system: "power",
      sphere: "destruction",
      id: "energy-blade-errata-1",
      modifies: "energy-blade",
      name: "Energy Blade (Revised)",
      sourceBook: "book-errata-2021",
    } as unknown as TalentEntry;
    const patch2 = {
      type: "talent" as const,
      system: "power",
      sphere: "destruction",
      id: "energy-blade-errata-2",
      modifies: "energy-blade",
      tags: ["blast-shape", "melee"],
      sourceBook: "book-errata-2023",
    } as unknown as TalentEntry;

    // Supply books deliberately out of chronological order to prove permutation invariance.
    const books = [
      {
        slug: "book-errata-2023",
        publishedDate: "2023-05-01",
        entries: [patch2],
      },
      {
        slug: "book-base",
        publishedDate: "2020-01-01",
        entries: [base],
      },
      {
        slug: "book-errata-2021",
        publishedDate: "2021-06-15",
        entries: [patch1],
      },
    ];

    const resolved = buildSpheresEntryStore(books);
    const records: PatchRecord[] = [
      recordOf(patch2 as unknown as PatchableEntry, "2023-05-01", 0),
      recordOf(base as unknown as PatchableEntry, "2020-01-01", 0),
      recordOf(patch1 as unknown as PatchableEntry, "2021-06-15", 0),
    ];

    const report = verifyErrataDag(records, {
      applyResult: toApplyResult(resolved),
    });

    expect(report.ok).toBe(true);
    expect(report.violations).toEqual([]);
    expect(report.baseCount).toBe(1);
    expect(report.patchCount).toBe(2);

    const key = contentEntryKey("talent", "power", "energy-blade");
    expect(resolved.entrySourceBook.get(key)).toBe("book-base");
    expect(resolved.entryPatchSourceBooks.get(key)).toEqual([
      "book-errata-2021",
      "book-errata-2023",
    ]);
  });

  it("invariant 1: rejects missing target and cross-type/cross-system targets", () => {
    const base = talent({
      id: "stone-blast",
      sourceBook: "book-a",
      system: "power",
    });
    const wrongSystemPatch: PatchableEntry = {
      type: "talent",
      system: "might",
      id: "stone-blast-fix",
      modifies: "stone-blast",
      sourceBook: "book-b",
      name: "Wrong System",
    };
    const wrongTypePatch: PatchableEntry = {
      type: "feat",
      system: "power",
      id: "stone-blast-feat-fix",
      modifies: "stone-blast",
      sourceBook: "book-b",
      name: "Wrong Type",
    };

    const report = verifyErrataDag([
      recordOf(base as unknown as PatchableEntry, "2020-01-01"),
      recordOf(wrongSystemPatch, "2021-01-01"),
      recordOf(wrongTypePatch, "2021-02-01"),
    ]);

    expect(report.ok).toBe(false);
    expect(report.violations.map((v) => v.code)).toEqual([
      "MISSING_TARGET",
      "MISSING_TARGET",
    ]);
  });

  it("invariant 1b: rejects chained patches by default and accepts them when explicitly enabled", () => {
    const base: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "base-talent",
      sourceBook: "book-1",
      name: "Base",
    };
    const p1: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "patch-1",
      modifies: "base-talent",
      sourceBook: "book-2",
      name: "Patch 1",
    };
    const p2: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "patch-2",
      modifies: "patch-1",
      sourceBook: "book-3",
      tier: "advanced",
    };

    const records = [
      recordOf(base, "2020-01-01"),
      recordOf(p1, "2021-01-01"),
      recordOf(p2, "2022-01-01"),
    ];

    const strict = verifyErrataDag(records);
    expect(strict.ok).toBe(false);
    expect(
      strict.violations.some((v) => v.code === "CHAINED_PATCH_UNSUPPORTED"),
    ).toBe(true);

    const chained = verifyErrataDag(records, { allowChainedPatches: true });
    expect(chained.ok).toBe(true);
  });

  it("invariant 2: detects self-loops and multi-node cycles in patch graphs", () => {
    const selfLoop: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "self-patch",
      modifies: "self-patch",
      sourceBook: "book-a",
      name: "Self Loop",
    };
    const cycleA: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "cycle-a",
      modifies: "cycle-b",
      sourceBook: "book-a",
      name: "A",
    };
    const cycleB: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "cycle-b",
      modifies: "cycle-a",
      sourceBook: "book-b",
      name: "B",
    };

    const report = verifyErrataDag([
      recordOf(selfLoop, "2021-01-01"),
      recordOf(cycleA, "2021-02-01"),
      recordOf(cycleB, "2021-03-01"),
    ]);

    expect(report.ok).toBe(false);
    expect(
      report.violations.filter((v) => v.code === "CYCLE_DETECTED"),
    ).toHaveLength(3);
  });

  it("invariant 3: rejects unparseable publishedDate values", () => {
    const base: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "spark",
      sourceBook: "book-1",
      name: "Spark",
    };
    const badDatePatch: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "spark-fix",
      modifies: "spark",
      sourceBook: "book-2",
      name: "Spark Revised",
    };

    const report = verifyErrataDag([
      recordOf(base, "2020-01-01"),
      recordOf(badDatePatch, "not-a-date"),
    ]);

    expect(report.ok).toBe(false);
    expect(
      report.violations.some((v) => v.code === "INVALID_PUBLISHED_DATE"),
    ).toBe(true);
  });

  it("invariant 4: catches mutated sourceBook, mutated identity, leftover modifies, and wrong patch provenance", () => {
    const base: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "barrier",
      sourceBook: "book-origin",
      name: "Barrier",
    };
    const patch: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "barrier-fix",
      modifies: "barrier",
      sourceBook: "book-errata",
      name: "Barrier (Errata)",
    };

    const key = contentEntryKey("talent", "power", "barrier");
    const brokenApplyResult: PatchApplyResult = {
      resolvedEntries: new Map([
        [
          key,
          {
            ...base,
            name: "Barrier (Errata)",
            sourceBook: "book-errata",
            modifies: "barrier",
          },
        ],
      ]),
      entrySourceBook: new Map([[key, "book-errata"]]),
      entryPatchSourceBooks: new Map([[key, []]]),
    };

    const report = verifyErrataDag(
      [recordOf(base, "2020-01-01"), recordOf(patch, "2021-01-01")],
      { applyResult: brokenApplyResult },
    );

    expect(report.ok).toBe(false);
    const codes = new Set(report.violations.map((v) => v.code));
    expect(codes.has("SOURCE_BOOK_MUTATED")).toBe(true);
    expect(codes.has("MODIFIES_NOT_STRIPPED")).toBe(true);
    expect(codes.has("PATCH_PROVENANCE_MISMATCH")).toBe(true);
  });

  it("invariant 5: accepts commuting same-date patches with disjoint fields and flags overlapping same-date conflicts", () => {
    const base: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis",
      sourceBook: "book-base",
      name: "Aegis",
      tier: "basic",
      tags: ["ward"],
    };
    const disjointA: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis-name",
      modifies: "aegis",
      sourceBook: "book-a",
      name: "Greater Aegis",
    };
    const disjointB: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis-tier",
      modifies: "aegis",
      sourceBook: "book-b",
      tier: "advanced",
    };

    const commuting = verifyErrataDag([
      recordOf(base, "2020-01-01"),
      recordOf(disjointA, "2022-04-01"),
      recordOf(disjointB, "2022-04-01"),
    ]);
    expect(commuting.ok).toBe(true);

    // Verify commutativity directly on applySinglePatch.
    const ab = applySinglePatch(applySinglePatch(base, disjointA), disjointB);
    const ba = applySinglePatch(applySinglePatch(base, disjointB), disjointA);
    expect(ab).toEqual(ba);
    expect(patchModifiedFields(disjointA)).toEqual(["name"]);
    expect(patchModifiedFields(disjointB)).toEqual(["tier"]);

    const conflictingB: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis-name-2",
      modifies: "aegis",
      sourceBook: "book-c",
      name: "Supreme Aegis",
    };
    const conflictReport = verifyErrataDag([
      recordOf(base, "2020-01-01"),
      recordOf(disjointA, "2022-04-01"),
      recordOf(conflictingB, "2022-04-01"),
    ]);
    expect(conflictReport.ok).toBe(false);
    expect(
      conflictReport.violations.some(
        (v) => v.code === "SAME_DATE_FIELD_CONFLICT",
      ),
    ).toBe(true);
  });

  it("verifies the entire live src/content/ corpus satisfies all errata DAG invariants", () => {
    const bookDates = new Map<string, string>();
    for (const dirent of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
      if (!dirent.isDirectory()) continue;
      const yamlPath = path.join(CONTENT_DIR, dirent.name, "_book.yaml");
      if (!existsSync(yamlPath)) continue;
      const meta = (parseYaml(readFileSync(yamlPath, "utf8")) ?? {}) as Record<
        string,
        unknown
      >;
      bookDates.set(
        dirent.name,
        typeof meta.publishedDate === "string"
          ? meta.publishedDate
          : "1970-01-01",
      );
    }

    const identityRecords: IdentityRecord<AnyEntry>[] = [];
    let idx = 0;
    for (const filePath of listMarkdownFiles(CONTENT_DIR)) {
      const rel = path.relative(CONTENT_DIR, filePath).replaceAll("\\", "/");
      const [bookSlug, ...rest] = rel.split("/");
      const inferred = inferFromPath(rest.join("/"));
      if (!inferred.type || inferred.type === "tag") continue;
      const data = parseFrontmatter(filePath);
      const id =
        typeof data.id === "string" ? data.id : path.basename(filePath, ".md");
      const entry = {
        ...data,
        id,
        type: inferred.type,
        system: inferred.system ?? (data.system as string | undefined),
        sourceBook: bookSlug,
      } as unknown as AnyEntry;
      identityRecords.push({
        sourceBook: bookSlug,
        publishedDate: bookDates.get(bookSlug) ?? "1970-01-01",
        sourceIndex: idx++,
        entry,
      });
    }

    const assigned = assignSystemUniqueIds(identityRecords);
    const patchRecords: PatchRecord[] = assigned.map((rec) => ({
      sourceBook: rec.sourceBook,
      publishedDate: rec.publishedDate,
      sourceIndex: rec.sourceIndex,
      entry: rec.entry as unknown as PatchableEntry,
    }));

    const report = verifyErrataDag(patchRecords);
    expect(report.violations).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.baseCount).toBeGreaterThan(1000);
  });

  it("reports DUPLICATE_KEY for duplicate base and patch ownKey entries without silent overwrite", () => {
    const baseA: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis",
      sourceBook: "book-a",
      name: "Aegis",
    };
    const baseB: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis",
      sourceBook: "book-b",
      name: "Aegis Duplicate",
    };
    const patchA: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis-errata",
      modifies: "aegis",
      sourceBook: "book-c",
      name: "Aegis Revised",
    };
    const patchB: PatchableEntry = {
      type: "talent",
      system: "power",
      id: "aegis-errata",
      modifies: "aegis",
      sourceBook: "book-d",
      name: "Aegis Revised 2",
    };

    const report = verifyErrataDag([
      recordOf(baseA, "2020-01-01", 0),
      recordOf(baseB, "2020-02-01", 1),
      recordOf(patchA, "2021-01-01", 2),
      recordOf(patchB, "2021-02-01", 3),
    ]);
    expect(report.ok).toBe(false);
    const dupViolations = report.violations.filter(
      (v) => v.code === "DUPLICATE_KEY",
    );
    expect(dupViolations).toHaveLength(2);
    expect(dupViolations[0]?.key).toBe("talent:power:aegis");
    expect(dupViolations[1]?.key).toBe("talent:power:aegis-errata");
  });

  it("orders same-date same-book patches deterministically by entry.id", () => {
    const sorted = [
      recordOf(
        {
          type: "talent",
          system: "power",
          id: "patch-z",
          sourceBook: "book-a",
        },
        "2021-01-01",
        0,
      ),
      recordOf(
        {
          type: "talent",
          system: "power",
          id: "patch-a",
          sourceBook: "book-a",
        },
        "2021-01-01",
        1,
      ),
    ].sort(comparePatchRecords);
    expect(sorted.map((r) => r.entry.id)).toEqual(["patch-a", "patch-z"]);
  });
});
