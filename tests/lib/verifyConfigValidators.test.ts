import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { verifyContentEntries } from "../../scripts/lib/content-entries-check.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
  resolveVerifyConfigPath,
} from "../../scripts/lib/verify-config.mjs";

const REPO_ROOT = path.resolve(__dirname, "../..");
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runBunScript(scriptRelPath: string, args: string[]): string {
  return execFileSync(
    process.execPath,
    [path.join(REPO_ROOT, scriptRelPath), ...args],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: "pipe",
    },
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("verify-config loader and parameterized validators", () => {
  it("resolves default and explicit --config paths and supports lazy section factories", async () => {
    const defaultPath = resolveVerifyConfigPath([], REPO_ROOT, REPO_ROOT);
    expect(defaultPath).toBe(path.join(REPO_ROOT, "wiki.verify.config.mjs"));

    const dir = makeTempDir("verify-cfg-");
    const customConfigPath = path.join(dir, "partner.verify.config.mjs");
    fs.writeFileSync(
      customConfigPath,
      `export default { siteSlug: "partner", contentDir: ${JSON.stringify(dir)}, dynamic: async (cfg) => ({ slug: cfg.siteSlug }) };\n`,
    );

    const resolved = resolveVerifyConfigPath(
      ["--config", customConfigPath, "--write"],
      REPO_ROOT,
      REPO_ROOT,
    );
    expect(resolved).toBe(customConfigPath);

    const loaded = await loadVerifyConfig({ configPath: resolved });
    expect(loaded.siteSlug).toBe("partner");
    await expect(resolveConfigSection(loaded.dynamic, loaded)).resolves.toEqual(
      { slug: "partner" },
    );
  });

  it("validates license values and CC-BY-4.0 attribution in verifyContentEntries", () => {
    const contentDir = makeTempDir("cc-by-validate-");
    fs.mkdirSync(path.join(contentDir, "valid-cc/items"), { recursive: true });
    fs.mkdirSync(path.join(contentDir, "missing-attr-community/items"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(contentDir, "staged-cc/items"), { recursive: true });
    fs.mkdirSync(path.join(contentDir, "bad-license/items"), {
      recursive: true,
    });

    fs.writeFileSync(
      path.join(contentDir, "valid-cc/_book.yaml"),
      'title: Valid CC\npublisher: Partner Press\npublishedDate: "2026-01-01"\nlicense: cc-by-4.0\nattribution: "Valid CC by Partner Press."\n',
    );
    fs.writeFileSync(
      path.join(contentDir, "valid-cc/items/one.md"),
      "---\nid: one\nname: One\n---\nValid body.\n",
    );

    fs.writeFileSync(
      path.join(contentDir, "missing-attr-community/_book.yaml"),
      'title: Community CC\npublisher: "Partner Wiki (Community)"\nlicense: cc-by-4.0\n',
    );
    fs.writeFileSync(
      path.join(contentDir, "missing-attr-community/items/two.md"),
      "---\nid: two\nname: Two\n---\nBody.\n",
    );

    fs.writeFileSync(
      path.join(contentDir, "staged-cc/_book.yaml"),
      "title: Staged CC\npublisher: Partner Press\nstaged: true\nlicense: cc-by-4.0\n",
    );
    fs.writeFileSync(
      path.join(contentDir, "staged-cc/items/three.md"),
      "---\nid: three\nname: Three\n---\nBody.\n",
    );

    fs.writeFileSync(
      path.join(contentDir, "bad-license/_book.yaml"),
      "title: Bad License\npublisher: Partner Press\nlicense: mit\n",
    );
    fs.writeFileSync(
      path.join(contentDir, "bad-license/items/four.md"),
      "---\nid: four\nname: Four\n---\nBody.\n",
    );

    const res = verifyContentEntries(contentDir, {
      inferFromPath: (rel) => ({
        type: "item",
        id: path.basename(rel, ".md"),
      }),
    });

    expect(res.passed).toBe(false);
    expect(res.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          "Missing attribution in missing-attr-community/_book.yaml",
        ),
        expect.stringContaining(
          'Invalid license "mit" in bad-license/_book.yaml',
        ),
      ]),
    );
    expect(res.errors).toHaveLength(2);
  });

  it("runs validate.mjs, check-content-routes.mjs, and check-toc.mjs from a custom --config", () => {
    const dir = makeTempDir("partner-cli-");
    const contentDir = path.join(dir, "content");
    const distDir = path.join(dir, "dist");
    fs.mkdirSync(path.join(contentDir, "core-book/elements"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(contentDir, "core-book/_book.yaml"),
      'title: Core Book\npublisher: Partner Press\npublishedDate: "2026-01-01"\nlicense: cc-by-4.0\nattribution: "Core Book by Partner Press."\n',
    );
    fs.writeFileSync(
      path.join(contentDir, "core-book/elements/fire-blast.md"),
      "---\nid: fire-blast\nname: Fire Blast\n---\nA blast of fire.\n",
    );

    fs.mkdirSync(path.join(distDir, "elements/fire-blast"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(distDir, "elements/fire-blast/index.html"),
      '<aside><a data-toc-item="fire-blast">Fire Blast</a></aside><section class="entry-card-block" id="fire-blast">Fire Blast</section>',
    );

    const configPath = path.join(dir, "wiki.verify.config.mjs");
    fs.writeFileSync(
      configPath,
      `
import path from "node:path";
export default {
  siteSlug: "partner",
  rootDir: ${JSON.stringify(dir)},
  contentDir: ${JSON.stringify(contentDir)},
  distDir: ${JSON.stringify(distDir)},
  toc: {
    hubRouteMatcher: (relPath) => /^elements\\/[^/]+\\/index\\.html$/.test(relPath),
  },
  contentValidation: async () => ({
    inferFromPath: (rel) => ({
      type: "element",
      id: path.basename(rel, ".md"),
    }),
  }),
  routes: async () => ({
    resolveEntriesForRouteCheck: () => [
      { type: "element", id: "fire-blast" },
    ],
    routeFor: (entry) => \`/elements/\${entry.id}/\`,
  }),
};
`,
    );

    const validateOut = runBunScript("scripts/validate.mjs", [
      "--config",
      configPath,
    ]);
    expect(validateOut).toContain("Validation passed. 1 files checked");

    const routesOut = runBunScript("scripts/check-content-routes.mjs", [
      "--config",
      configPath,
    ]);
    expect(routesOut).toContain(
      "Content route and SEO checks passed for 1 entries.",
    );

    const tocOut = runBunScript("scripts/check-toc.mjs", [
      "--config",
      configPath,
    ]);
    expect(tocOut).toContain("TOC audit passed across 1 sphere pages");

    // Verify invalid CC-BY book without attribution fails validate.mjs CLI.
    fs.writeFileSync(
      path.join(contentDir, "core-book/_book.yaml"),
      'title: Core Book\npublisher: Partner Press\npublishedDate: "2026-01-01"\nlicense: cc-by-4.0\n',
    );
    expect(() =>
      runBunScript("scripts/validate.mjs", ["--config", configPath]),
    ).toThrow();
  });
});
