import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { measureJsPayload } from "../../scripts/lib/js-payload.mjs";
import { runLinkCheck } from "../../scripts/lib/link-checker.mjs";
import { runPerformanceCheck } from "../../scripts/lib/performance-checker.mjs";

const tempDirs: string[] = [];

function makeTempDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-core-check-"));
  tempDirs.push(dir);
  return dir;
}

function writeFixture(root: string, relPath: string, content: string): void {
  const fullPath = path.join(root, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("runLinkCheck (parameterized core runner)", () => {
  it("validates internal links and anchors against a custom partner origin and basePath", () => {
    const distDir = makeTempDist();
    writeFixture(
      distDir,
      "index.html",
      `<!doctype html><html><body><a href="/kin/elements/fire/#burn">Fire</a><a href="https://spheres.wiki/power/">Spheres</a></body></html>`,
    );
    writeFixture(
      distDir,
      "elements/fire/index.html",
      `<!doctype html><html><body><h2 id="burn">Burn</h2></body></html>`,
    );

    const result = runLinkCheck({
      distDir,
      basePath: "/kin/",
      origin: "https://kineticist.spheres.wiki",
    });

    expect(result.htmlFileCount).toBe(2);
    expect(result.errors).toEqual([]);
  });

  it("reports missing targets, missing anchors, and wrong base paths", () => {
    const distDir = makeTempDist();
    writeFixture(
      distDir,
      "index.html",
      `<!doctype html><html><body>
        <a href="/wrong-base/">Wrong base</a>
        <a href="/kin/missing/">Missing</a>
        <a href="/kin/elements/fire/#nope">Missing anchor</a>
      </body></html>`,
    );
    writeFixture(
      distDir,
      "elements/fire/index.html",
      `<!doctype html><html><body><h2 id="burn">Burn</h2></body></html>`,
    );

    const result = runLinkCheck({
      distDir,
      basePath: "/kin/",
      origin: "https://kineticist.spheres.wiki",
    });

    expect(result.errors).toHaveLength(3);
    expect(result.errors[0]).toContain("missing /kin/ base path");
    expect(result.errors[1]).toContain("no generated target");
    expect(result.errors[2]).toContain("missing anchor #nope");
  });
});

describe("runPerformanceCheck (parameterized core runner)", () => {
  it("enforces site-supplied HTML and JSON budgets without Spheres-specific assumptions", () => {
    const distDir = makeTempDist();
    writeFixture(distDir, "elements/fire/index.html", "x".repeat(120));
    writeFixture(distDir, "search/data.json", "{}".padEnd(500, " "));

    const passResult = runPerformanceCheck({
      distDir,
      budgets: [
        {
          label: "element",
          max: 256,
          matches: (file: string) => file.startsWith("elements/"),
        },
      ],
      jsonBudgets: [
        {
          label: "search json",
          max: 1024,
          matches: (file: string) => file === "search/data.json",
        },
      ],
      logger: () => {},
    });
    expect(passResult).toEqual({
      checkedHtml: 1,
      checkedJson: 1,
      failures: [],
    });

    const failResult = runPerformanceCheck({
      distDir,
      budgets: [
        {
          label: "element",
          max: 50,
          matches: (file: string) => file.startsWith("elements/"),
        },
      ],
      jsonBudgets: [],
      logger: () => {},
    });
    expect(failResult.failures).toHaveLength(1);
    expect(failResult.failures[0]).toContain("elements/fire/index.html");
  });

  it("enforces maxMedian, summaryOnly, and cold-load JS graph budgets", () => {
    const distDir = makeTempDist();
    writeFixture(
      distDir,
      "index.html",
      '<!doctype html><html><head><script type="module" src="/_astro/entry.js"></script></head><body>ok</body></html>',
    );
    writeFixture(
      distDir,
      "_astro/entry.js",
      'import"./dep.js";console.log(1);',
    );
    writeFixture(distDir, "_astro/dep.js", "export const x = 'hello world';");
    writeFixture(distDir, "detail/a/index.html", "a".repeat(100));
    writeFixture(distDir, "detail/b/index.html", "b".repeat(200));
    writeFixture(distDir, "detail/c/index.html", "c".repeat(250));

    const logs: string[] = [];
    const passResult = runPerformanceCheck({
      distDir,
      budgets: [
        {
          label: "detail",
          max: 300,
          maxMedian: 220,
          summaryOnly: true,
          matches: (file: string) => file.startsWith("detail/"),
        },
      ],
      resolveJsRoutes: () => ["index.html"],
      jsBudget: {
        label: "Cold-load JS",
        measure: measureJsPayload,
        maxTotalBytes: 200,
        maxModuleCount: 2,
      },
      logger: (line: string) => logs.push(line),
    });

    expect(passResult.failures).toEqual([]);
    expect(passResult.checkedHtml).toBe(3);
    expect(logs.some((line) => line.startsWith("detail (3 routes):"))).toBe(
      true,
    );

    const failResult = runPerformanceCheck({
      distDir,
      budgets: [
        {
          label: "detail",
          max: 300,
          maxMedian: 150,
          summaryOnly: true,
          matches: (file: string) => file.startsWith("detail/"),
        },
      ],
      resolveJsRoutes: () => ["index.html"],
      jsBudget: {
        label: "Cold-load JS",
        measure: measureJsPayload,
        maxTotalBytes: 20,
        maxModuleCount: 1,
      },
      logger: () => {},
    });

    expect(failResult.failures).toHaveLength(3);
    expect(failResult.failures[0]).toContain("median budget is 150");
    expect(failResult.failures[1]).toContain("budget is 20");
    expect(failResult.failures[2]).toContain("loads 2 modules; budget is 1");
  });
});
