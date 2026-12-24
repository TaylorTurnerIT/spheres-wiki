import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASTRO_CACHE_INPUTS,
  CI_CLASSIFICATION_RULES,
  classifyChangedFiles,
  computeAstroCacheKey,
  shouldDeployWorkflowRun,
} from "../../scripts/classify-ci-changes.mjs";
import {
  parseRunParallelArgs,
  runCommandsInParallel,
} from "../../scripts/run-parallel.mjs";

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
      "scripts/check-archetype-metadata.mjs",
      "scripts/check-feat-category-tags.mjs",
      "scripts/check-cross-sphere.mjs",
      "scripts/check-identity-collisions.mjs",
      "scripts/check-base-abilities.mjs",
      "scripts/lib/tag-validation.mjs",
      "wiki.verify.config.mjs",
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
          "scripts/convert-wikidot.mjs",
          "scripts/converter/core/pipeline.mjs",
          "scripts/converter/spheres/talent.mjs",
          "scripts/pull-source.mjs",
          "scripts/repair-feat-category-membership.mjs",
          "scripts/promote-import-queue.mjs",
          "scripts/sync-wikidot-rolling.mjs",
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
          "scripts/lib/entry-validation.mjs",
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

  it("classifies every script referenced in package.json and .github/workflows/*.yml explicitly", () => {
    const rootDir = process.cwd();
    const scriptRefRe = /scripts\/[A-Za-z0-9_./-]+\.(?:mjs|json|js|ts)/g;
    const sources = [
      fs.readFileSync(path.join(rootDir, "package.json"), "utf8"),
      ...fs
        .readdirSync(path.join(rootDir, ".github/workflows"))
        .filter((file) => /\.ya?ml$/.test(file))
        .map((file) =>
          fs.readFileSync(
            path.join(rootDir, ".github/workflows", file),
            "utf8",
          ),
        ),
    ];
    const referencedScripts = new Set<string>();
    for (const source of sources) {
      for (const match of source.matchAll(scriptRefRe)) {
        referencedScripts.add(match[0]);
      }
    }

    const expected: Record<string, { content: boolean; site: boolean }> = {
      "scripts/build-import-queue-payload.mjs": { content: false, site: true },
      "scripts/check-archetype-metadata.mjs": { content: true, site: true },
      "scripts/check-assets.mjs": { content: false, site: true },
      "scripts/check-base-abilities.mjs": { content: true, site: true },
      "scripts/check-compiled-themes.mjs": { content: false, site: true },
      "scripts/check-content-routes.mjs": { content: false, site: true },
      "scripts/check-cross-sphere.mjs": { content: true, site: true },
      "scripts/check-feat-category-membership.mjs": {
        content: true,
        site: true,
      },
      "scripts/check-feat-category-tags.mjs": { content: true, site: true },
      "scripts/check-flash-invariants.mjs": { content: false, site: true },
      "scripts/check-identity-collisions.mjs": { content: true, site: true },
      "scripts/check-idioms.mjs": { content: false, site: true },
      "scripts/check-links.mjs": { content: false, site: true },
      "scripts/check-perf-browser.mjs": { content: false, site: true },
      "scripts/check-perf-stats.mjs": { content: false, site: true },
      "scripts/check-performance.mjs": { content: false, site: true },
      "scripts/check-toc.mjs": { content: false, site: true },
      "scripts/check-visual-diff.mjs": { content: false, site: true },
      "scripts/classify-ci-changes.mjs": { content: false, site: true },
      "scripts/convert-wikidot.mjs": { content: false, site: false },
      "scripts/fuzz-ux.mjs": { content: false, site: true },
      "scripts/palette-tool.mjs": { content: false, site: false },
      "scripts/promote-import-queue.mjs": { content: false, site: false },
      "scripts/pull-source.mjs": { content: false, site: false },
      "scripts/repair-feat-category-membership.mjs": {
        content: false,
        site: false,
      },
      "scripts/run-parallel.mjs": { content: true, site: true },
      "scripts/spheres-verify.mjs": { content: false, site: true },
      "scripts/sync-wikidot-rolling.mjs": { content: false, site: false },
      "scripts/validate-entries.mjs": { content: true, site: false },
      "scripts/validate.mjs": { content: true, site: true },
      "scripts/verify-css-equivalence.mjs": { content: false, site: true },
    };

    expect(CI_CLASSIFICATION_RULES.content.exact).toContain(
      "scripts/check-archetype-metadata.mjs",
    );
    expect(CI_CLASSIFICATION_RULES.content.exact).toContain(
      "wiki.verify.config.mjs",
    );
    expect([...referencedScripts].sort()).toEqual(Object.keys(expected).sort());

    for (const [scriptPath, flags] of Object.entries(expected)) {
      expect(
        classifyChangedFiles([scriptPath], "pull_request"),
        scriptPath,
      ).toEqual({
        ...flags,
        lhciRuns: 1,
      });
    }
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

  it("parses optional --concurrency, --timeout-ms, env defaults, and -- separator", () => {
    expect(parseRunParallelArgs(["echo a", "echo b"], {})).toEqual({
      commands: ["echo a", "echo b"],
      concurrency: 0,
      timeoutMs: 0,
    });
    expect(
      parseRunParallelArgs(
        ["--concurrency", "2", "--timeout-ms=500", "cmd1"],
        {},
      ),
    ).toEqual({
      commands: ["cmd1"],
      concurrency: 2,
      timeoutMs: 500,
    });
    expect(
      parseRunParallelArgs(["--", "--literal-cmd"], {
        RUN_PARALLEL_CONCURRENCY: "3",
        RUN_PARALLEL_TIMEOUT_MS: "1500",
      }),
    ).toEqual({
      commands: ["--literal-cmd"],
      concurrency: 3,
      timeoutMs: 1500,
    });
    expect(() =>
      parseRunParallelArgs(["--concurrency", "0", "cmd1"], {}),
    ).toThrow(/Invalid --concurrency/);
    expect(() =>
      parseRunParallelArgs(["--timeout-ms", "-1", "cmd1"], {}),
    ).toThrow(/Invalid --timeout-ms/);
  });

  it("respects concurrency limits while preserving result order", async () => {
    let active = 0;
    let peak = 0;
    const { ok, results } = await runCommandsInParallel(
      ["c1", "c2", "c3", "c4"],
      async (command) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) =>
          setTimeout(resolve, command === "c1" ? 25 : 5),
        );
        active -= 1;
        return { code: 0, stdout: command, stderr: "", durationMs: 1 };
      },
      () => {},
      { concurrency: 2 },
    );

    expect(ok).toBe(true);
    expect(peak).toBeLessThanOrEqual(2);
    expect(results.map((r) => r.command)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("stops launching queued commands when aborted by a shutdown signal", async () => {
    const controller = new AbortController();
    const executed: string[] = [];
    const { ok, results } = await runCommandsInParallel(
      ["first", "second", "third"],
      async (command) => {
        executed.push(command);
        if (command === "first") controller.abort("SIGTERM");
        return { code: 0, stdout: "", stderr: "", durationMs: 1 };
      },
      () => {},
      { concurrency: 1, signal: controller.signal },
    );

    expect(ok).toBe(false);
    expect(executed).toEqual(["first"]);
    expect(results).toHaveLength(1);
  });

  it("terminates timed-out child processes cleanly with default runner", async () => {
    const { ok, results } = await runCommandsInParallel(
      [
        `node -e "setTimeout(() => console.log('late'), 5000)"`,
        `node -e "console.log('fast')"`,
      ],
      undefined,
      () => {},
      { timeoutMs: 150, killGraceMs: 100 },
    );

    expect(ok).toBe(false);
    expect(results[0].code).toBe(124);
    expect(results[0].timedOut).toBe(true);
    expect(results[0].stderr).toContain("timed out");
    expect(results[1].code).toBe(0);
    expect(results[1].stdout.trim()).toBe("fast");
  });
});
