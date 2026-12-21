import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runLinkCheck } from "../../scripts/lib/link-checker.mjs";

const tempDirs: string[] = [];

function makeTempDist(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-link-check-"));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("link-checker malformed external URL guard", () => {
  it("rejects http:/https: hrefs missing // while allowing valid external and mailto links", () => {
    const distDir = makeTempDist({
      "index.html": `<!doctype html><html><body>
        <a href="https://aonprd.com/SpellDisplay.aspx?ItemName=Bane">valid</a>
        <a href="mailto:admin@spheres.wiki">mail</a>
        <a href="https:*aonprd.com/SpellDisplay.aspx?ItemName=Bane">broken-star</a>
        <a href="http:example.com/foo">broken-http</a>
      </body></html>`,
    });

    const result = runLinkCheck({
      distDir,
      checkIntegrity: () => [],
    });

    expect(result.errors).toEqual([
      "index.html: malformed external URL (missing //): https:*aonprd.com/SpellDisplay.aspx?ItemName=Bane",
      "index.html: malformed external URL (missing //): http:example.com/foo",
    ]);
  });

  it("reports cached root-relative broken links on every page while resolving page-local hashes independently", () => {
    const distDir = makeTempDist({
      "a/index.html": `<!doctype html><html><body>
        <h2 id="local-a">A</h2>
        <a href="#local-a">ok-local</a>
        <a href="/missing-root/">broken-root</a>
      </body></html>`,
      "b/index.html": `<!doctype html><html><body>
        <a href="#local-a">broken-local</a>
        <a href="/missing-root/">broken-root</a>
      </body></html>`,
    });

    const result = runLinkCheck({
      distDir,
      checkIntegrity: () => [],
    });

    expect(result.errors).toEqual([
      "a/index.html: no generated target: /missing-root/",
      "b/index.html: missing anchor #local-a: #local-a",
      "b/index.html: no generated target: /missing-root/",
    ]);
  });

  it("rejects internal directory links missing a trailing slash while allowing direct files", () => {
    const distDir = makeTempDist({
      "index.html": `<!doctype html><html><body>
        <a href="/power/">ok-dir</a>
        <a href="/power">missing-slash</a>
        <a href="/rss.xml">ok-file</a>
      </body></html>`,
      "power/index.html": `<!doctype html><html><body>Power</body></html>`,
      "rss.xml": `<rss />`,
    });

    const result = runLinkCheck({
      distDir,
      checkIntegrity: () => [],
    });

    expect(result.errors).toEqual([
      "index.html: missing trailing slash: /power",
    ]);
  });
});
