import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildSelfConflictsReport,
  collectSelfConflicts,
  focusExcerpt,
  groupSelfConflicts,
} from "../../scripts/generate-self-conflicts-report.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeRecord(overrides: Record<string, unknown> = {}) {
  return {
    page: "alpha-page",
    id: "sample-talent",
    name: "Sample Talent",
    system: "power",
    category: "rules",
    kind: "talent",
    repoPath: "src/content/book/power/spheres/sample/talents/sample-talent.md",
    mode: "standalone",
    sourceLine: 10,
    sourceHash: "aaaa1111bbbb2222",
    entryHash: "cccc3333dddd4444",
    verdict: "mismatch",
    sourceWords: 20,
    entryWords: 20,
    recall: 0.9,
    precision: 0.9,
    ...overrides,
  };
}

describe("generate-self-conflicts-report", () => {
  it("collects mismatch self-conflicts, pairs them with exact/equivalent records, and summarizes minor-drift", () => {
    const records = [
      makeRecord({
        page: "feat-list",
        id: "alpha",
        name: "Alpha",
        sourceLine: 12,
        verdict: "mismatch",
        exactOnPage: "sphere-a",
        changedNumbers: ["+2 -> +1"],
      }),
      makeRecord({
        page: "sphere-a",
        id: "alpha",
        name: "Alpha",
        sourceLine: 44,
        verdict: "exact",
      }),
      makeRecord({
        page: "feat-list",
        id: "beta",
        name: "Beta",
        sourceLine: 25,
        verdict: "mismatch",
        exactOnPage: "sphere-b",
      }),
      makeRecord({
        page: "sphere-b",
        id: "beta",
        name: "Beta",
        sourceLine: 88,
        verdict: "equivalent",
      }),
      makeRecord({
        page: "feat-list",
        id: "gamma",
        name: "Gamma",
        verdict: "minor-drift",
        exactOnPage: "sphere-a",
      }),
      makeRecord({
        page: "other-list",
        id: "delta",
        name: "Delta",
        verdict: "minor-drift",
        exactOnPage: "sphere-c",
      }),
      makeRecord({
        page: "feat-list",
        id: "repo-only",
        name: "Repo Only",
        verdict: "mismatch",
      }),
    ];

    const collected = collectSelfConflicts(records);
    expect(collected.mismatches).toHaveLength(2);
    expect(collected.mismatches[0].exact?.sourceLine).toBe(44);
    expect(collected.mismatches[1].exact?.verdict).toBe("equivalent");
    expect(collected.mismatches[1].exact?.sourceLine).toBe(88);
    expect(collected.minorDriftCount).toBe(2);
    expect(collected.minorDriftPairCount).toBe(2);
  });

  it("groups conflicts by page pair sorted by count descending with deterministic tiebreakers", () => {
    const conflicts = [
      {
        mismatch: makeRecord({
          page: "z-page",
          exactOnPage: "b-canon",
          id: "item-1",
          sourceLine: 30,
        }),
        exact: makeRecord({ page: "b-canon", verdict: "exact", sourceLine: 5 }),
      },
      {
        mismatch: makeRecord({
          page: "a-page",
          exactOnPage: "c-canon",
          id: "item-2",
          sourceLine: 20,
        }),
        exact: makeRecord({ page: "c-canon", verdict: "exact", sourceLine: 6 }),
      },
      {
        mismatch: makeRecord({
          page: "a-page",
          exactOnPage: "b-canon",
          id: "second-by-line",
          sourceLine: 50,
        }),
        exact: makeRecord({ page: "b-canon", verdict: "exact", sourceLine: 9 }),
      },
      {
        mismatch: makeRecord({
          page: "a-page",
          exactOnPage: "b-canon",
          id: "first-by-line",
          sourceLine: 15,
        }),
        exact: makeRecord({ page: "b-canon", verdict: "exact", sourceLine: 7 }),
      },
    ];

    const groups = groupSelfConflicts(conflicts);
    expect(
      groups.map((g) => `${g.page}->${g.exactOnPage}:${g.items.length}`),
    ).toEqual(["a-page->b-canon:2", "a-page->c-canon:1", "z-page->b-canon:1"]);
    expect(
      groups[0].items.map(
        (item: { mismatch: { id: string } }) => item.mismatch.id,
      ),
    ).toEqual(["first-by-line", "second-by-line"]);
  });

  it("focuses side-by-side excerpts on the first differing sentence and strips Wikidot div chrome", () => {
    const sharedIntro =
      "This long opening sentence describes the shared preamble in full detail so the combined block exceeds the compact excerpt budget by a clear margin.";
    const sharedSecond =
      "A second identical sentence pads the shared block further before the rules diverge on the next line.";
    const left = [
      "++++ ##000000|Sample Talent##",
      sharedIntro,
      sharedSecond,
      "You deal 1d6 fire damage and cannot move.",
      "[[/div]]",
    ];
    const right = [
      "++++ Sample Talent",
      sharedIntro,
      sharedSecond,
      "You deal 1d8 fire damage and can move.",
    ];

    const [leftOut, rightOut] = focusExcerpt(left, right, 160);
    expect(leftOut.startsWith("… ")).toBe(true);
    expect(leftOut).toContain("1d6 fire damage");
    expect(leftOut).not.toContain("[[/div]]");
    expect(rightOut).toContain("1d8 fire damage");
  });

  it("builds a deterministic Markdown report from synthetic proof, inventory, and archive files", () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "self-conflicts-report-"),
    );
    tempDirs.push(tmpDir);

    const archiveDir = path.join(tmpDir, "pages");
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(archiveDir, "advanced-talents.txt"),
      [
        "+ Advanced Talents",
        "++++ ##000000|Boiling Lord##",
        "**Prerequisites:** Weather sphere, 5th CL or higher.",
        "Rain deals 1d6 fire damage. You cannot use this underwater.",
        "",
        "++++ Cold Lord",
        "Minor wording difference only.",
      ].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(archiveDir, "weather.txt"),
      [
        "+ Weather",
        "++++ Boiling Lord",
        "**Prerequisites:** Weather sphere, caster level 5th.",
        "Rain deals 1d8 fire damage. You can use this underwater.",
        "",
        "++++ Cold Lord",
        "Minor wording differences only.",
      ].join("\n"),
      "utf8",
    );

    const inventoryPath = path.join(tmpDir, "wikidot-inventory.json");
    fs.writeFileSync(
      inventoryPath,
      JSON.stringify({
        pages: [
          {
            slug: "advanced-talents",
            file: "advanced-talents.txt",
            items: [
              {
                id: "boiling-lord",
                name: "Boiling Lord",
                repo_path: "src/content/book/power/weather/boiling-lord.md",
              },
              {
                id: "cold-lord",
                name: "Cold Lord",
                repo_path: "src/content/book/power/weather/cold-lord.md",
              },
            ],
          },
          {
            slug: "weather",
            file: "weather.txt",
            items: [
              {
                id: "boiling-lord",
                name: "Boiling Lord",
                repo_path: "src/content/book/power/weather/boiling-lord.md",
              },
              {
                id: "cold-lord",
                name: "Cold Lord",
                repo_path: "src/content/book/power/weather/cold-lord.md",
              },
            ],
          },
        ],
      }),
      "utf8",
    );

    const proofPath = path.join(tmpDir, "entry-validation-proof.jsonl");
    const proofRecords = [
      makeRecord({
        page: "advanced-talents",
        id: "boiling-lord",
        name: "Boiling Lord",
        repoPath: "src/content/book/power/weather/boiling-lord.md",
        sourceLine: 2,
        verdict: "mismatch",
        exactOnPage: "weather",
        changedNumbers: ["1d6 -> 1d8"],
        changedNegations: ["-cannot"],
        missingSamples: ["cl or higher"],
        extraSamples: ["caster level"],
      }),
      makeRecord({
        page: "weather",
        id: "boiling-lord",
        name: "Boiling Lord",
        repoPath: "src/content/book/power/weather/boiling-lord.md",
        sourceLine: 2,
        verdict: "exact",
      }),
      makeRecord({
        page: "advanced-talents",
        id: "cold-lord",
        name: "Cold Lord",
        repoPath: "src/content/book/power/weather/cold-lord.md",
        sourceLine: 6,
        verdict: "minor-drift",
        exactOnPage: "weather",
      }),
    ];
    fs.writeFileSync(
      proofPath,
      `${proofRecords.map((r) => JSON.stringify(r)).join("\n")}\n`,
      "utf8",
    );

    const first = buildSelfConflictsReport({
      proofPath,
      inventoryPath,
      archiveDir,
    });
    const second = buildSelfConflictsReport({
      proofPath,
      inventoryPath,
      archiveDir,
    });

    expect(first.markdown).toBe(second.markdown);
    expect(first.totalMismatches).toBe(1);
    expect(first.pairCount).toBe(1);
    expect(first.minorDriftCount).toBe(1);
    expect(first.minorDriftPairCount).toBe(1);
    expect(first.markdown).toContain(
      "**1** `minor-drift` entries across **1** page pairs",
    );
    expect(first.markdown).toContain("## `advanced-talents` vs `weather` (1)");
    expect(first.markdown).toContain("### Boiling Lord (`boiling-lord`)");
    expect(first.markdown).toContain(
      "`advanced-talents` (`advanced-talents.txt`, L2)",
    );
    expect(first.markdown).toContain("`weather` (`weather.txt`, L2, exact)");
    expect(first.markdown).toContain("`1d6 -> 1d8`");
    expect(first.markdown).toContain("`-cannot`");
    expect(first.markdown).toContain("##000000\\|Boiling Lord##");
  });
});
