import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { discoverLiveBookSlugs } from "@/spheres/liveBooks";

const tempDirs: string[] = [];

function makeTempContentDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-live-books-"));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPath: string, content: string): void {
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

describe("discoverLiveBookSlugs", () => {
  it("discovers only directories with both _book.yaml and at least one nested .md file", () => {
    const contentDir = makeTempContentDir();
    writeFile(contentDir, "zeta-book/_book.yaml", "title: Zeta\n");
    writeFile(contentDir, "zeta-book/power/spheres/fire/a.md", "# A\n");
    writeFile(contentDir, "alpha-book/_book.yaml", "title: Alpha\n");
    writeFile(contentDir, "alpha-book/readme.md", "# Alpha\n");
    writeFile(contentDir, "placeholder-book/_book.yaml", "title: Stub\n");
    writeFile(contentDir, "no-yaml-book/entry.md", "# Orphan\n");
    writeFile(contentDir, "stray.md", "# Ignored root file\n");

    expect(discoverLiveBookSlugs(contentDir)).toEqual([
      "alpha-book",
      "zeta-book",
    ]);
  });

  it("returns an empty array when the directory does not exist", () => {
    expect(
      discoverLiveBookSlugs(path.join(os.tmpdir(), "nonexistent-spheres-dir")),
    ).toEqual([]);
  });

  it("discovers the live Spheres content books accurately", () => {
    const slugs = discoverLiveBookSlugs();
    expect(slugs).toContain("__built-in__");
    expect(slugs).toContain("ultimate-spheres-of-power");
    expect(slugs).toContain("spheres-of-might");
    expect(slugs.length).toBeGreaterThan(100);
    expect([...slugs].sort((a, b) => a.localeCompare(b))).toEqual(slugs);
  });
});
