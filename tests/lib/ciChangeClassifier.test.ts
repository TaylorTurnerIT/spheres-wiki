import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASTRO_CACHE_INPUTS,
  classifyChangedFiles,
  computeAstroCacheKey,
  shouldDeployWorkflowRun,
} from "../../scripts/classify-ci-changes.mjs";
import { runCommandsInParallel } from "../../scripts/run-parallel.mjs";

describe("classifyChangedFiles", () => {
  it("runs all jobs with 2 Lighthouse runs on non-PR events", () => {
    expect(classifyChangedFiles(["README.md"], "push")).toEqual({
      content: true,
      site: true,
      lhciRuns: 2,
    });
    expect(classifyChangedFiles([], "workflow_dispatch")).toEqual({
      content: true,
      site: true,
      lhciRuns: 2,
    });
  });

  it("falls back safely to running content and site on empty PR file lists", () => {
    expect(classifyChangedFiles([], "pull_request")).toEqual({
      content: true,
      site: true,
      lhciRuns: 1,
    });
    expect(
      classifyChangedFiles(null as unknown as string[], "pull_request"),
    ).toEqual({
      content: true,
      site: true,
      lhciRuns: 1,
    });
  });

  it("enables content and site on content, schema, sprite, or workflow changes", () => {
    const contentTriggers = [
      "sites/spheres/src/content/spheres-of-power/power/spheres/warp/warp.md",
      "sites/spheres/src/content.config.ts",
      "sites/spheres/src/config/site.ts",
      "sites/spheres/src/spheres/lib/inferFromPath.ts",
      "sites/spheres/src/spheres/lib/entryIdentity.ts",
      "sites/spheres/src/spheres/lib/entryNormalization.ts",
      "packages/core/src/content/entryStore.ts",
      "packages/core/src/content/identity.ts",
      "sites/spheres/src/spheres/entryStore.ts",
      "sites/spheres/src/spheres/wikiPlugins.ts",
      "packages/pf1e/src/lib/featCategories.ts",
      "sites/spheres/src/spheres/lib/pagesIndex.ts",
      "sites/spheres/src/config/expected-dual-spheres.json",
      "packages/core/src/components/CoreSvgSprite.astro",
      "packages/spheres/src/components/SpheresSvgSprite.astro",
      "packages/spheres/src/assets/spheres-icons/warp.webp",
      "sites/spheres/src/assets/covers/sop.webp",
      "scripts/run-parallel.mjs",
      "scripts/validate.mjs",
      "scripts/check-feat-category-tags.mjs",
      "scripts/check-cross-sphere.mjs",
      "scripts/check-identity-collisions.mjs",
      "scripts/check-base-abilities.mjs",
      "scripts/lib/tag-validation.mjs",
      "tests/lib/content-audit.test.ts",
      "tests/lib/book-yaml.test.ts",
      "package.json",
      "bun.lock",
      ".github/workflows/deploy.yml",
    ];

    for (const file of contentTriggers) {
      expect(classifyChangedFiles([file], "pull_request"), file).toEqual({
        content: true,
        site: true,
        lhciRuns: 1,
      });
    }
  });

  it("skips content validation on UI/CSS-only PRs while still building site", () => {
    expect(
      classifyChangedFiles(
        [
          "sites/spheres/src/styles/index.css",
          "sites/spheres/src/pages/index.astro",
        ],
        "pull_request",
      ),
    ).toEqual({
      content: false,
      site: true,
      lhciRuns: 1,
    });
  });

  it("does not over-trigger content validation on CSS conformance, idiom, or equivalence helpers", () => {
    expect(
      classifyChangedFiles(
        [
          "scripts/lib/css-conformance.mjs",
          "scripts/lib/idiom-checks.mjs",
          "scripts/lib/css-equivalence.mjs",
          "scripts/lib/layer-boundaries.mjs",
          "scripts/css-conformance-budget.json",
          "scripts/ux-fuzzer-budget.json",
          "scripts/fuzz-ux.mjs",
          "scripts/lib/ux-fuzzer-checks.mjs",
          "scripts/verify-css-equivalence.mjs",
          "scripts/spheres-verify.mjs",
          "perf-budgets.json",
          "scripts/check-perf-stats.mjs",
          "scripts/check-perf-browser.mjs",
          "scripts/lib/perf-stats-math.mjs",
          "scripts/lib/perf-static-audit.mjs",
          "scripts/lib/perf-browser-audit.mjs",
          "scripts/lib/perf-browser-flows.mjs",
          "scripts/lib/perf-browser-server.mjs",
        ],
        "pull_request",
      ),
    ).toEqual({
      content: false,
      site: true,
      lhciRuns: 1,
    });
  });

  it("skips both content and site on docs-only PRs", () => {
    expect(
      classifyChangedFiles(
        [
          "docs/notes.md",
          "context/plan.md",
          "README.md",
          "SPEC.md",
          "AGENTS.md",
          "DESIGN.md",
          "FALLOW_GUIDE.md",
          "CLAUDE.md",
          "GEMINI.md",
        ],
        "pull_request",
      ),
    ).toEqual({
      content: false,
      site: false,
      lhciRuns: 1,
    });
  });

  it("skips content and site on offline ETL-only script and test PRs", () => {
    expect(
      classifyChangedFiles(
        [
          "scripts/parse-old-sop.mjs",
          "scripts/reconcile-wikidot-inventory.mjs",
          "scripts/generate-bestial-traits.mjs",
          "scripts/palette-tool.mjs",
          "tests/lib/selfConflictsReport.test.ts",
          "tests/lib/reconcileWikidotInventory.test.ts",
          "tests/lib/entryValidation.test.ts",
          "tests/lib/inventoryEvidence.test.ts",
          "tests/lib/parseOldSopFeats.test.ts",
        ],
        "pull_request",
      ),
    ).toEqual({
      content: false,
      site: false,
      lhciRuns: 1,
    });
  });

  it("skips site while keeping content on scripts/lib validation or inventory helpers", () => {
    expect(
      classifyChangedFiles(
        [
          "scripts/lib/entry-validation-rules.mjs",
          "scripts/lib/inventory-diff.mjs",
        ],
        "pull_request",
      ),
    ).toEqual({
      content: true,
      site: false,
      lhciRuns: 1,
    });
  });

  it("keeps site enabled if any file falls outside the non-site allowlist", () => {
    expect(
      classifyChangedFiles(
        ["README.md", "sites/spheres/src/styles/global.css"],
        "pull_request",
      ),
    ).toEqual({
      content: false,
      site: true,
      lhciRuns: 1,
    });
  });

  it("runs content without site for validate-entries.mjs-only changes", () => {
    expect(
      classifyChangedFiles(["scripts/validate-entries.mjs"], "pull_request"),
    ).toEqual({
      content: true,
      site: false,
      lhciRuns: 1,
    });
  });

  it("gates workflow_run deployments on success and recent import-queue commit", () => {
    const now = 1_700_000_000;
    expect(
      shouldDeployWorkflowRun({
        conclusion: "success",
        commitEpoch: now - 120,
        nowSeconds: now,
      }),
    ).toBe(true);
    expect(
      shouldDeployWorkflowRun({
        conclusion: "failure",
        commitEpoch: now - 120,
        nowSeconds: now,
      }),
    ).toBe(false);
    expect(
      shouldDeployWorkflowRun({
        conclusion: "success",
        commitEpoch: now - 3600,
        nowSeconds: now,
      }),
    ).toBe(false);
    expect(
      shouldDeployWorkflowRun({
        conclusion: "success",
        commitEpoch: null,
        nowSeconds: now,
      }),
    ).toBe(false);
  });
});

describe("computeAstroCacheKey", () => {
  it("is deterministic and changes when any tracked input SHA changes", () => {
    const shas = new Map<string, string>();
    const revParse = (spec: string) => shas.get(spec) ?? `sha-${spec}`;

    const key1 = computeAstroCacheKey(revParse);
    const key2 = computeAstroCacheKey(revParse);
    expect(key1).toMatch(/^[0-9a-f]{16}$/);
    expect(key1).toBe(key2);

    shas.set("HEAD:sites/spheres/src/content", "updated-content-tree");
    const key3 = computeAstroCacheKey(revParse);
    expect(key3).not.toBe(key1);

    shas.set("HEAD:packages/core/src/lib/articleToc.ts", "updated-article-toc");
    const key4 = computeAstroCacheKey(revParse);
    expect(key4).not.toBe(key3);
  });

  it("references only existing repo files and directories in ASTRO_CACHE_INPUTS", () => {
    const rootDir = process.cwd();
    for (const spec of ASTRO_CACHE_INPUTS) {
      expect(spec.startsWith("HEAD:")).toBe(true);
      const rel = spec.slice("HEAD:".length);
      expect(fs.existsSync(path.join(rootDir, rel)), spec).toBe(true);
    }
  });
});

describe("runCommandsInParallel", () => {
  it("succeeds when all commands exit 0", async () => {
    const printed: string[] = [];
    const { ok, results } = await runCommandsInParallel(
      ["cmd-a", "cmd-b"],
      async (command) => ({
        code: 0,
        stdout: `${command}-ok\n`,
        stderr: "",
        durationMs: 5,
      }),
      (result) => {
        printed.push(result.command);
      },
    );

    expect(ok).toBe(true);
    expect(results).toHaveLength(2);
    expect(printed).toEqual(["cmd-a", "cmd-b"]);
  });

  it("runs all commands and fails if any command exits non-zero", async () => {
    const executed: string[] = [];
    const { ok, results } = await runCommandsInParallel(
      ["cmd-pass", "cmd-fail", "cmd-after"],
      async (command) => {
        executed.push(command);
        return {
          code: command === "cmd-fail" ? 2 : 0,
          stdout: "",
          stderr: command === "cmd-fail" ? "boom\n" : "",
          durationMs: 3,
        };
      },
      () => {},
    );

    expect(ok).toBe(false);
    expect(executed).toEqual(["cmd-pass", "cmd-fail", "cmd-after"]);
    expect(results.map((r) => r.code)).toEqual([0, 2, 0]);
  });
});
