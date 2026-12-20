import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCoreIdiomChecks } from "../../scripts/lib/idiom-checks.mjs";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-svg-ban-"));
  tempDirs.push(dir);
  return dir;
}

function writeTmp(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("V96 custom SVG ban in runCoreIdiomChecks", () => {
  it('allows sprite consumers using <svg><use href="#..."/></svg>', () => {
    const root = makeTempDir();
    writeTmp(
      root,
      "packages/core/src/components/NoteCallout.astro",
      '<svg class="note-icon" viewBox="0 0 512 512" aria-hidden="true"><use href="#gi-feather" /></svg>\n',
    );
    const result = runCoreIdiomChecks(root);
    expect(result.passed).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it("blocks new inline <svg> with custom vector primitives", () => {
    const root = makeTempDir();
    writeTmp(
      root,
      "packages/core/src/components/NewBadge.astro",
      '<svg viewBox="0 0 16 16"><path d="M1 1L15 15" /></svg>\n',
    );
    const result = runCoreIdiomChecks(root);
    expect(result.passed).toBe(false);
    expect(result.failures.join("\n")).toContain("V96");
    expect(result.failures.join("\n")).toContain(
      "packages/core/src/components/NewBadge.astro",
    );
  });

  it("blocks data:image/svg+xml data URIs", () => {
    const root = makeTempDir();
    writeTmp(
      root,
      "packages/core/src/styles/custom.css",
      '.badge { background-image: url("data:image/svg+xml;utf8,<svg></svg>"); }\n',
    );
    const result = runCoreIdiomChecks(root);
    expect(result.passed).toBe(false);
    expect(result.failures.join("\n")).toContain("V96");
  });

  it("blocks new standalone .svg asset files outside the allowlist", () => {
    const root = makeTempDir();
    writeTmp(
      root,
      "sites/spheres/src/assets/custom-feather.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0h16" /></svg>\n',
    );
    const result = runCoreIdiomChecks(root);
    expect(result.passed).toBe(false);
    expect(result.failures.join("\n")).toContain(
      "sites/spheres/src/assets/custom-feather.svg",
    );
  });
});
