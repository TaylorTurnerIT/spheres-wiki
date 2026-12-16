import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const workflowsDir = fileURLToPath(
  new URL("../../.github/workflows/", import.meta.url),
);

const workflow = parse(
  readFileSync(path.join(workflowsDir, "deploy.yml"), "utf8"),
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

describe("CI build contract", () => {
  it("removes duplicate test.yml workflow in favor of unified deploy.yml", () => {
    expect(existsSync(path.join(workflowsDir, "test.yml"))).toBe(false);
  });

  it("pins every workflow action reference to an immutable 40-char commit SHA", () => {
    const jobs = Object.values(workflow.jobs) as Array<Record<string, any>>;
    let actionStepCount = 0;
    for (const job of jobs) {
      for (const step of (job.steps ?? []) as Array<Record<string, any>>) {
        if (!step.uses) continue;
        actionStepCount += 1;
        expect(step.uses).toMatch(/^[^@]+@[0-9a-f]{40}$/);
      }
    }
    expect(actionStepCount).toBeGreaterThan(0);
  });

  it("V82 gives Fallow a fetchable base ref in the checks checkout", () => {
    const job = workflow.jobs.checks;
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
    expect(steps[baseIndex]?.run).toContain(
      [
        "FALLOW_AUDIT_BASE=origin/",
        String.fromCharCode(36),
        "{GITHUB_BASE_REF:-main}",
      ].join(""),
    );
  });

  it("V86 installs the locked Puppeteer browser and shares its path with browser checks", () => {
    const steps = workflow.jobs.build.steps as Array<Record<string, any>>;
    const resolveIndex = steps.findIndex(
      (step) => step.id === "chrome-version",
    );
    const chromeIndex = steps.findIndex((step) => step.id === "chrome");
    const selectIndex = steps.findIndex((step) => step.env?.INSTALLED_CHROME);
    const smokeIndex = steps.findIndex((step) => step.id === "browser-smoke");
    const fuzzIndex = steps.findIndex((step) => step.id === "ux-fuzz");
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
    expect(lighthouseIndex).toBeGreaterThan(fuzzIndex);
    expect(steps[smokeIndex].shell).toBe("bash");
    expect(steps[smokeIndex].run).toContain(
      "bun run test:browser 2>&1 | tee test-results/view-transition/browser.log",
    );
    expect(steps[fuzzIndex].run).toContain("bun run test:ux-fuzz");
    const reports = steps.find((step) =>
      usesAction(step, "actions/upload-artifact"),
    );
    expect(reports?.if).toBe("always()");
    expect(reports?.with.path).toContain("test-results/view-transition/");
    expect(reports?.with.path).toContain("test-results/ux-fuzz-report.json");
    expect(reports?.with.path).toContain(".lighthouseci/");
    expect(reports?.with["include-hidden-files"]).toBe(true);
  });

  it("V87 checks one unchanged build before upload for PR, main, manual, and workflow_run sync runs", () => {
    expect(workflow.on).toEqual({
      push: { branches: ["main"] },
      pull_request: { branches: ["main"] },
      workflow_dispatch: null,
      workflow_run: {
        workflows: ["Rolling Wikidot Content Sync"],
        types: ["completed"],
      },
    });
    expect(workflow.jobs.changes.outputs.queue_changed).toBe(
      `\${{ steps.classify.outputs.queue_changed }}`,
    );
    expect(workflow.jobs.checks.if).toBe(
      "github.event_name != 'workflow_run' || needs.changes.outputs.queue_changed == 'true'",
    );
    expect(workflow.jobs.content.if).toBe(
      "(github.event_name != 'pull_request' || needs.changes.outputs.content == 'true') && (github.event_name != 'workflow_run' || needs.changes.outputs.queue_changed == 'true')",
    );
    const build = workflow.jobs.build;
    expect(build.if).toBe(
      "(github.event_name != 'pull_request' || needs.changes.outputs.site == 'true') && (github.event_name != 'workflow_run' || needs.changes.outputs.queue_changed == 'true')",
    );
    expect(build["continue-on-error"]).toBeUndefined();
    const steps = build.steps as Array<Record<string, any>>;
    expect(
      steps.filter((step) => usesAction(step, "actions/checkout")),
    ).toHaveLength(1);
    const checkoutStep = steps.find((step) =>
      usesAction(step, "actions/checkout"),
    );
    expect(checkoutStep?.with?.ref).toBe(
      `\${{ github.event_name == 'workflow_run' && 'main' || '' }}`,
    );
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
    const required = ["static-build", "browser-smoke", "ux-fuzz", "lighthouse"];
    let previous = -1;
    for (const id of required) {
      const index = steps.findIndex((step) => step.id === id);
      expect(index).toBeGreaterThan(previous);
      expect(steps[index].if).toBeUndefined();
      expect(steps[index]["continue-on-error"]).toBeUndefined();
      previous = index;
    }
    expect(steps[previous].run).toBe(
      `bunx lhci autorun --collect.numberOfRuns=\${{ needs.changes.outputs.lhci_runs }}`,
    );
    const uploadIndex = steps.findIndex((step) =>
      usesAction(step, "actions/upload-pages-artifact"),
    );
    expect(uploadIndex).toBeGreaterThan(previous);
    expect(steps[uploadIndex].with.path).toBe("dist");
    // No command may rebuild or modify the checked tree before packaging it.
    expect(
      steps.slice(previous + 1, uploadIndex).every((step) => !step.run),
    ).toBe(true);
  });

  it("V87 refuses missing, skipped or failed gates before upload and deployment", () => {
    const steps = workflow.jobs.build.steps as Array<Record<string, any>>;
    const upload = steps.find((step) =>
      usesAction(step, "actions/upload-pages-artifact"),
    );
    // Native GitHub outcome checks require literal success: failure, cancelled,
    // skipped and missing outcomes cannot satisfy any of these comparisons.
    expect(upload?.if.replace(/\s+/g, " ").trim()).toBe(
      "success() && github.event_name != 'pull_request' && " +
        "steps.static-build.outcome == 'success' && " +
        "steps.browser-smoke.outcome == 'success' && " +
        "steps.ux-fuzz.outcome == 'success' && " +
        "steps.lighthouse.outcome == 'success'",
    );
    expect(workflow.jobs.deploy.needs).toEqual(["checks", "content", "build"]);
    expect(workflow.jobs.deploy.if).toBe(
      "github.event_name != 'pull_request' && needs.checks.result == 'success' && needs.content.result == 'success' && needs.build.result == 'success'",
    );
    expect(workflow.jobs.deploy.steps).toHaveLength(1);
    expect(workflow.jobs.deploy.steps[0].id).toBe("deployment");
    expect(
      usesAction(workflow.jobs.deploy.steps[0], "actions/deploy-pages"),
    ).toBe(true);
  });

  it("enforces strict exact-match Astro caching after bun install without restore-keys", () => {
    for (const [jobName, prefix] of [
      ["checks", "astro-sync-"],
      ["build", "astro-build-"],
    ] as const) {
      const steps = workflow.jobs[jobName].steps as Array<Record<string, any>>;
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
        `${prefix}\${{ runner.os }}-\${{ needs.changes.outputs.astro_cache_key }}`,
      );
      expect(astroCache.with["restore-keys"]).toBeUndefined();
    }
  });

  it("gates the checks job on bun audit --audit-level=high without continue-on-error", () => {
    const steps = workflow.jobs.checks.steps as Array<Record<string, any>>;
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
    const steps = workflow.jobs.changes.steps as Array<Record<string, any>>;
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
});
