import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkCrossSphereEntries } from "../../scripts/check-cross-sphere.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("checkCrossSphereEntries (V26 canonical path normalization)", () => {
  it("catches minimal-frontmatter talents and feats missing dualSphere", () => {
    const root = makeTempDir("cross-sphere-");
    const contentDir = path.join(root, "content");
    const expectedPath = path.join(root, "expected.json");

    writeFile(
      expectedPath,
      JSON.stringify([
        "alteration::eagle's gift",
        "creation::cooperative destruction",
        "illusion::tactile illusion",
      ]),
    );
    writeFile(
      path.join(contentDir, "test-book/_book.yaml"),
      'title: Test Book\npublisher: Test\npublishedDate: "2026-01-01"\n',
    );
    // V26 minimal frontmatter: no type:, no system:; feat sphere comes from frontmatter
    // when filed under feats/<category>/<id>.md, while talent sphere is path-derived.
    writeFile(
      path.join(
        contentDir,
        "test-book/power/spheres/alteration/talents/eagles-gift.md",
      ),
      "---\nid: eagles-gift\nname: Eagle’s Gift\ntier: basic\n---\nBody.\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/feats/creation/cooperative-destruction.md",
      ),
      "---\nid: cooperative-destruction\nname: Cooperative Destruction\nsphere: creation\n---\nBody.\n",
    );
    // Compliant dual-sphere entry with explicit dualSphere
    writeFile(
      path.join(
        contentDir,
        "test-book/power/feats/illusion/tactile-illusion.md",
      ),
      "---\nid: tactile-illusion\nname: Tactile Illusion\nsphere: illusion\ndualSphere: telekinesis\n---\nBody.\n",
    );

    const result = checkCrossSphereEntries(contentDir, expectedPath);

    expect(result.passed).toBe(false);
    expect(result.checkedCount).toBe(3);
    expect(result.expectedCount).toBe(3);
    expect(result.missing.map((item) => item.key).sort()).toEqual([
      "alteration::eagle's gift",
      "creation::cooperative destruction",
    ]);
  });

  it("infers feat sphere from nested spheres/<sphere>/feats/<id> paths", () => {
    const root = makeTempDir("cross-sphere-nested-");
    const contentDir = path.join(root, "content");
    const expectedPath = path.join(root, "expected.json");

    writeFile(expectedPath, JSON.stringify(["dark::shadow veil"]));
    writeFile(
      path.join(contentDir, "test-book/_book.yaml"),
      'title: Test Book\npublisher: Test\npublishedDate: "2026-01-01"\n',
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/spheres/dark/feats/shadow-veil.md",
      ),
      "---\nid: shadow-veil\nname: Shadow Veil\n---\nBody.\n",
    );

    const result = checkCrossSphereEntries(contentDir, expectedPath);
    expect(result.passed).toBe(false);
    expect(result.missing).toEqual([
      {
        relPath: "test-book/power/spheres/dark/feats/shadow-veil.md",
        name: "Shadow Veil",
        sphere: "dark",
        type: "feat",
        key: "dark::shadow veil",
      },
    ]);
  });

  it("passes when all matching minimal-frontmatter entries specify dualSphere", () => {
    const root = makeTempDir("cross-sphere-pass-");
    const contentDir = path.join(root, "content");
    const expectedPath = path.join(root, "expected.json");

    writeFile(expectedPath, JSON.stringify(["dark::shadow veil"]));
    writeFile(
      path.join(contentDir, "test-book/_book.yaml"),
      'title: Test Book\npublisher: Test\npublishedDate: "2026-01-01"\n',
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/spheres/dark/feats/shadow-veil.md",
      ),
      "---\nid: shadow-veil\nname: Shadow Veil\ndualSphere: illusion\n---\nBody.\n",
    );

    const result = checkCrossSphereEntries(contentDir, expectedPath);
    expect(result.passed).toBe(true);
    expect(result.checkedCount).toBe(1);
    expect(result.missing).toEqual([]);
  });
});
