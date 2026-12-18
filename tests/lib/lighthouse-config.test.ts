import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const workflowsDir = fileURLToPath(
  new URL("../../.github/workflows/", import.meta.url),
);

const lighthouseConfig = JSON.parse(
  readFileSync(new URL("../../lighthouserc.json", import.meta.url), "utf8"),
) as {
  ci: {
    collect: {
      staticDistDir?: string;
      url: string[];
      settings: { chromeFlags: string };
    };
    assert: {
      assertions: Record<string, unknown>;
    };
  };
};
const verifyWorkflow = readFileSync(
  new URL("../../.github/workflows/verify-wiki.yml", import.meta.url),
  "utf8",
);
const verifyWorkflowParsed = parse(verifyWorkflow) as {
  jobs: Record<string, { steps?: Array<Record<string, any>> }>;
};
const tabbedContent = readFileSync(
  new URL(
    "../../packages/core/src/components/TabbedContent.astro",
    import.meta.url,
  ),
  "utf8",
);
const tabbedContentClient = readFileSync(
  new URL(
    "../../packages/core/src/lib/tabbedContentClient.ts",
    import.meta.url,
  ),
  "utf8",
);
const castingTraditionsPage = readFileSync(
  new URL(
    "../../sites/spheres/src/pages/power/casting-traditions/index.astro",
    import.meta.url,
  ),
  "utf8",
);
const traditionBuilderComponent = readFileSync(
  new URL(
    "../../packages/spheres/src/castingTraditions/TraditionBuilder.astro",
    import.meta.url,
  ),
  "utf8",
);
const traditionBuilderClient = readFileSync(
  new URL(
    "../../packages/spheres/src/castingTraditions/traditionBuilderClient.ts",
    import.meta.url,
  ),
  "utf8",
);

describe("Lighthouse CI deployment-path configuration", () => {
  it("targets Astro Preview under the deployed base path", () => {
    const { collect } = lighthouseConfig.ci;

    expect(collect.staticDistDir).toBeUndefined();
    expect(collect.url.length).toBeGreaterThan(0);

    for (const targetUrl of collect.url) {
      const target = new URL(targetUrl);
      expect(target.origin).toBe("http://127.0.0.1:4321");
      expect(target.pathname.startsWith("/")).toBe(true);
      expect(target.pathname.startsWith("/spheres-wiki/")).toBe(false);
    }

    expect(new URL(collect.url[0]).pathname).toBe("/");
    expect(collect.settings.chromeFlags).toBe(
      "--no-sandbox --disable-dev-shm-usage",
    );
  });

  it("keeps asset and layout regressions as blocking assertions", () => {
    const { assertions } = lighthouseConfig.ci.assert;

    expect(assertions["errors-in-console"]).toEqual(["error", { minScore: 1 }]);
    expect(assertions["categories:performance"]).toEqual([
      "error",
      { minScore: 0.9 },
    ]);
    expect(assertions["largest-contentful-paint"]).toEqual([
      "error",
      { maxNumericValue: 2500 },
    ]);
    expect(assertions["total-blocking-time"]).toEqual([
      "error",
      { maxNumericValue: 200 },
    ]);
    expect(assertions["cumulative-layout-shift"]).toEqual([
      "error",
      { maxNumericValue: 0.05 },
    ]);
  });

  it("uses the real Preview server without rewriting the build tree", () => {
    expect(verifyWorkflow).toContain("bun run preview -- --host 127.0.0.1");
    expect(verifyWorkflow).toContain("http://127.0.0.1:4321/");
    expect(verifyWorkflow).not.toContain("ln -sfn . dist/spheres-wiki");
    expect(existsSync(path.join(workflowsDir, "test.yml"))).toBe(false);
  });

  it("makes full CI builds independent of shallow PR checkouts", () => {
    const checkSteps = verifyWorkflowParsed.jobs.checks.steps ?? [];
    const checkout = checkSteps.find(
      (step) =>
        typeof step.uses === "string" &&
        step.uses.startsWith("actions/checkout@"),
    );
    expect(checkout?.with?.["fetch-depth"]).toBe(0);
    expect(
      checkSteps.some(
        (step) =>
          typeof step.run === "string" &&
          step.run.includes(`FALLOW_AUDIT_BASE=origin/\${CI_BASE_REF:-main}`),
      ),
    ).toBe(true);
  });

  it("keeps large casting-tradition payloads behind base-path routes", () => {
    expect(tabbedContent).toContain("data-tab-content-src");
    expect(tabbedContent).toContain("deferredTabs");
    expect(tabbedContent).toContain("../lib/tabbedContentClient");
    expect(tabbedContentClient).toContain("tab-content:loaded");
    expect(tabbedContentClient).toContain("DOMContentLoaded");
    expect(tabbedContentClient).toContain("setTimeout(activateInitialTab, 0)");
    expect(tabbedContentClient).toContain('document.readyState !== "loading"');
    expect(tabbedContentClient).toContain("initializedContainers");
    expect(tabbedContentClient).toContain("containers.every");
    expect(castingTraditionsPage).toContain(
      'deferredContentBase={url("/power/casting-traditions/tabs")}',
    );
    expect(castingTraditionsPage).toContain(
      'builderDataSrc={url("/power/casting-traditions/builder-data.json")}',
    );
    expect(traditionBuilderComponent).toContain(
      "data-builder-data-src={builderDataSrc}",
    );
    expect(traditionBuilderClient).toContain("DOMContentLoaded");
    expect(traditionBuilderClient).toContain(
      'document.readyState !== "loading"',
    );
    expect(castingTraditionsPage).not.toContain("tradition-builder-data");
    expect(traditionBuilderComponent).not.toContain("tradition-builder-data");
  });
});
