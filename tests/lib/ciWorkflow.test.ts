import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import verifyConfig from "../../wiki.verify.config.mjs";

const workflowsDir = fileURLToPath(
  new URL("../../.github/workflows/", import.meta.url),
);

const deployWorkflow = parse(
  readFileSync(path.join(workflowsDir, "deploy.yml"), "utf8"),
);
const verifyWorkflow = parse(
  readFileSync(path.join(workflowsDir, "verify-wiki.yml"), "utf8"),
);

function usesAction(
  step: Record<string, any> | undefined,
  repo: string,
): boolean {
  return (
    typeof step?.uses === "string" &&
    new RegExp(
      `^${repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}@[0-9a-f]{40}$`,
    ).test(step.uses)
  );
}

describe("CI build contract (deploy.yml + reusable verify-wiki.yml)", () => {
  it("removes duplicate test.yml workflow and delegates verification from deploy.yml to verify-wiki.yml", () => {
    expect(existsSync(path.join(workflowsDir, "test.yml"))).toBe(false);
    expect(existsSync(path.join(workflowsDir, "verify-wiki.yml"))).toBe(true);
    expect(verifyWorkflow.on).toHaveProperty("workflow_call");
    expect(deployWorkflow.jobs.verify.uses).toBe(
      "./.github/workflows/verify-wiki.yml",
    );
  });

  it("pins every workflow action reference to an immutable 40-char commit SHA across deploy.yml and verify-wiki.yml", () => {
    let actionStepCount = 0;
    for (const wf of [deployWorkflow, verifyWorkflow]) {
      const jobs = Object.values(wf.jobs) as Array<Record<string, any>>;
      for (const job of jobs) {
        for (const step of (job.steps ?? []) as Array<Record<string, any>>) {
          if (!step.uses) continue;
          actionStepCount += 1;
          expect(step.uses).toMatch(/^[^@]+@[0-9a-f]{40}$/);
        }
      }
    }
    expect(actionStepCount).toBeGreaterThan(0);
  });

  it("V82 gives Fallow a fetchable base ref in the checks checkout", () => {
    const job = verifyWorkflow.jobs.checks;
    const steps = job.steps as Array<Record<string, any>>;
    const checkoutIndex = steps.findIndex((step) =>
      usesAction(step, "actions/checkout"),
    );
    const baseIndex = steps.findIndex(
      (step) =>
        typeof step.run === "string" && step.run.includes("FALLOW_AUDIT_BASE"),
    );
    const staticIndex = steps.findIndex(
      (step) => step.run === "bun run check:static",
    );

    expect(checkoutIndex).toBeGreaterThanOrEqual(0);
    expect(steps[checkoutIndex]?.with?.["fetch-depth"]).toBe(0);
    expect(baseIndex).toBeGreaterThan(checkoutIndex);
    expect(baseIndex).toBeLessThan(staticIndex);
    expect(steps[baseIndex]?.env?.CI_BASE_REF).toBe(`\${{ inputs.base_ref }}`);
    expect(steps[baseIndex]?.run).toContain(
      `FALLOW_AUDIT_BASE=origin/\${CI_BASE_REF:-main}`,
    );
    expect(deployWorkflow.jobs.verify.with.base_ref).toBe(
      `\${{ github.base_ref || 'main' }}`,
    );
  });

  it("V86 installs the locked Puppeteer browser and shares its path with browser checks", () => {
    const steps = verifyWorkflow.jobs.build.steps as Array<Record<string, any>>;
    const resolveIndex = steps.findIndex(
      (step) => step.id === "chrome-version",
    );
    const chromeIndex = steps.findIndex((step) => step.id === "chrome");
    const selectIndex = steps.findIndex((step) => step.env?.INSTALLED_CHROME);
    const smokeIndex = steps.findIndex((step) => step.id === "browser-smoke");
    const fuzzIndex = steps.findIndex((step) => step.id === "ux-fuzz");
    const perfBrowserIndex = steps.findIndex(
      (step) => step.id === "perf-browser",
    );
    const lighthouseIndex = steps.findIndex((step) => step.id === "lighthouse");

    expect(resolveIndex).toBeGreaterThanOrEqual(0);
    expect(steps[resolveIndex].run).toContain('from "puppeteer-core"');
    expect(steps[resolveIndex].run).toContain("PUPPETEER_REVISIONS.chrome");
    expect(chromeIndex).toBeGreaterThan(resolveIndex);
    expect(usesAction(steps[chromeIndex], "browser-actions/setup-chrome")).toBe(
      true,
    );
    expect(steps[chromeIndex].with).toEqual({
      "chrome-version": `\${{ steps.chrome-version.outputs.version }}`,
      "install-dependencies": true,
    });
    expect(selectIndex).toBeGreaterThan(chromeIndex);
    expect(steps[selectIndex].env.INSTALLED_CHROME).toBe(
      `\${{ steps.chrome.outputs.chrome-path }}`,
    );
    expect(steps[selectIndex].run).toContain(
      'echo "CHROME_PATH=$INSTALLED_CHROME" >> "$GITHUB_ENV"',
    );
    expect(smokeIndex).toBeGreaterThan(selectIndex);
    expect(fuzzIndex).toBeGreaterThan(smokeIndex);
    expect(perfBrowserIndex).toBeGreaterThan(fuzzIndex);
    expect(lighthouseIndex).toBeGreaterThan(perfBrowserIndex);
    expect(steps[smokeIndex].shell).toBe("bash");
    expect(steps[smokeIndex].run).toContain(
      "bun run test:browser 2>&1 | tee test-results/view-transition/browser.log",
    );
    expect(steps[fuzzIndex].run).toContain("bun run test:ux-fuzz");
    expect(steps[perfBrowserIndex].run).toContain(
      "scripts/check-perf-browser.mjs --mode ci",
    );
    const reports = steps.find((step) =>
      usesAction(step, "actions/upload-artifact"),
    );
    expect(reports?.if).toBe("always()");
    expect(reports?.with.path).toContain("test-results/view-transition/");
    expect(reports?.with.path).toContain("test-results/ux-fuzz-report.json");
    expect(reports?.with.path).toContain("test-results/perf-static.json");
    expect(reports?.with.path).toContain("test-results/perf-static.md");
    expect(reports?.with.path).toContain("test-results/perf-browser.json");
    expect(reports?.with.path).toContain("test-results/perf-browser.md");
    expect(reports?.with.path).toContain(".lighthouseci/");
    expect(reports?.with["include-hidden-files"]).toBe(true);
  });

  it("V87 checks one unchanged build before upload for PR, main, manual, and workflow_run sync runs", () => {
    expect(deployWorkflow.on).toEqual({
      push: { branches: ["main"] },
      pull_request: { branches: ["main"] },
      workflow_dispatch: null,
      workflow_run: {
        workflows: ["Rolling Wikidot Content Sync"],
        types: ["completed"],
      },
    });
    expect(deployWorkflow.jobs.changes.outputs.queue_changed).toBe(
      `\${{ steps.classify.outputs.queue_changed }}`,
    );
    expect(deployWorkflow.jobs.verify.if).toBe(
      "github.event_name != 'workflow_run' || needs.changes.outputs.queue_changed == 'true'",
    );
    expect(deployWorkflow.jobs.verify.with.run_content).toBe(
      `\${{ github.event_name != 'pull_request' || needs.changes.outputs.content == 'true' }}`,
    );
    expect(deployWorkflow.jobs.verify.with.run_site).toBe(
      `\${{ github.event_name != 'pull_request' || needs.changes.outputs.site == 'true' }}`,
    );
    expect(deployWorkflow.jobs.verify.with.upload_pages).toBe(
      `\${{ github.event_name != 'pull_request' }}`,
    );
    expect(deployWorkflow.jobs.verify.with.checkout_ref).toBe(
      `\${{ github.event_name == 'workflow_run' && 'main' || '' }}`,
    );

    const build = verifyWorkflow.jobs.build;
    expect(build.if).toBe("inputs.run_site");
    expect(build["continue-on-error"]).toBeUndefined();
    const steps = build.steps as Array<Record<string, any>>;
    expect(
      steps.filter((step) => usesAction(step, "actions/checkout")),
    ).toHaveLength(1);
    const checkoutStep = steps.find((step) =>
      usesAction(step, "actions/checkout"),
    );
    expect(checkoutStep?.with?.ref).toBe(`\${{ inputs.checkout_ref }}`);
    const fetchQueueIndex = steps.findIndex(
      (step) =>
        typeof step.run === "string" &&
        step.run.includes("refs/heads/import-queue"),
    );
    const buildIndex = steps.findIndex(
      (step) => step.run === "bun run build:site",
    );
    expect(fetchQueueIndex).toBeGreaterThanOrEqual(0);
    expect(fetchQueueIndex).toBeLessThan(buildIndex);
    expect(
      steps.filter((step) => step.run === "bun run build:site"),
    ).toHaveLength(1);
    const required = [
      "static-build",
      "perf-stats",
      "browser-smoke",
      "ux-fuzz",
      "perf-browser",
      "lighthouse",
    ];
    let previous = -1;
    for (const id of required) {
      const index = steps.findIndex((step) => step.id === id);
      expect(index).toBeGreaterThan(previous);
      expect(steps[index].if).toBeUndefined();
      expect(steps[index]["continue-on-error"]).toBeUndefined();
      previous = index;
    }
    expect(steps[previous].env?.LHCI_RUNS).toBe(`\${{ inputs.lhci_runs }}`);
    expect(steps[previous].run).toBe(
      'bunx lhci autorun --collect.numberOfRuns="$LHCI_RUNS"',
    );
    const uploadIndex = steps.findIndex((step) =>
      usesAction(step, "actions/upload-pages-artifact"),
    );
    expect(uploadIndex).toBeGreaterThan(previous);
    expect(steps[uploadIndex].with.path).toBe("dist");
    expect(
      steps.slice(previous + 1, uploadIndex).every((step) => !step.run),
    ).toBe(true);
  });

  it("V87 refuses missing, skipped or failed gates before upload and deployment", () => {
    const steps = verifyWorkflow.jobs.build.steps as Array<Record<string, any>>;
    const upload = steps.find((step) =>
      usesAction(step, "actions/upload-pages-artifact"),
    );
    expect(upload?.if.replace(/\s+/g, " ").trim()).toBe(
      "success() && inputs.upload_pages && " +
        "steps.static-build.outcome == 'success' && " +
        "steps.perf-stats.outcome == 'success' && " +
        "steps.browser-smoke.outcome == 'success' && " +
        "steps.flash-invariants.outcome == 'success' && " +
        "steps.ux-fuzz.outcome == 'success' && " +
        "steps.perf-browser.outcome == 'success' && " +
        "steps.lighthouse.outcome == 'success'",
    );
    expect(deployWorkflow.jobs.deploy.needs).toEqual(["changes", "verify"]);
    expect(deployWorkflow.jobs.deploy.if).toBe(
      "github.event_name != 'pull_request' && needs.verify.result == 'success'",
    );
    expect(deployWorkflow.jobs.deploy.steps).toHaveLength(1);
    expect(deployWorkflow.jobs.deploy.steps[0].id).toBe("deployment");
    expect(
      usesAction(deployWorkflow.jobs.deploy.steps[0], "actions/deploy-pages"),
    ).toBe(true);
  });

  it("enforces strict exact-match Astro caching after bun install without restore-keys", () => {
    for (const [jobName, prefix] of [
      ["checks", "astro-sync-"],
      ["build", "astro-build-"],
    ] as const) {
      const steps = verifyWorkflow.jobs[jobName].steps as Array<
        Record<string, any>
      >;
      const installIndex = steps.findIndex(
        (step) => step.run === "bun install --frozen-lockfile",
      );
      const cacheIndex = steps.findIndex(
        (step) =>
          usesAction(step, "actions/cache") &&
          typeof step.with?.path === "string" &&
          step.with.path.includes("node_modules/.astro"),
      );
      expect(installIndex).toBeGreaterThanOrEqual(0);
      expect(cacheIndex).toBeGreaterThan(installIndex);
      const astroCache = steps[cacheIndex];
      expect(astroCache.with.path).toContain(".astro");
      expect(astroCache.with.path).toContain("node_modules/.astro");
      expect(astroCache.with.key).toBe(
        `${prefix}\${{ runner.os }}-\${{ inputs.astro_cache_key }}`,
      );
      expect(astroCache.with["restore-keys"]).toBeUndefined();
    }
  });

  it("gates the checks job on bun audit --audit-level=high without continue-on-error", () => {
    const steps = verifyWorkflow.jobs.checks.steps as Array<
      Record<string, any>
    >;
    const installIndex = steps.findIndex(
      (step) => step.run === "bun install --frozen-lockfile",
    );
    const auditIndex = steps.findIndex(
      (step) =>
        typeof step.run === "string" &&
        step.run.includes("bun audit --audit-level=high"),
    );

    expect(installIndex).toBeGreaterThanOrEqual(0);
    expect(auditIndex).toBeGreaterThan(installIndex);
    expect(steps[auditIndex]["continue-on-error"]).toBeUndefined();
  });

  it("passes untrusted GitHub event and ref expressions through env: in the classify step (#275)", () => {
    const steps = deployWorkflow.jobs.changes.steps as Array<
      Record<string, any>
    >;
    const classify = steps.find((step) => step.id === "classify");
    expect(classify).toBeDefined();
    expect(classify?.run).not.toContain(`\${{`);
    expect(classify?.env?.CI_EVENT_NAME).toBe(`\${{ github.event_name }}`);
    expect(classify?.env?.CI_BASE_REF).toBe(
      `\${{ github.base_ref || 'main' }}`,
    );
    expect(classify?.env?.CI_WORKFLOW_CONCLUSION).toBe(
      `\${{ github.event.workflow_run.conclusion || '' }}`,
    );
  });

  it("exposes a valid site-level wiki.verify.config.mjs for spheres-verify", () => {
    expect(verifyConfig.siteSlug).toBe("spheres");
    expect(verifyConfig.themeConfig.themes.length).toBeGreaterThan(0);
    expect(typeof verifyConfig.toc.hubRouteMatcher).toBe("function");
    expect(verifyConfig.smoke.fromRoute).toBe("/feats/");
    expect(verifyConfig.smoke.toRoute).toBe("/power/");
  });
});
