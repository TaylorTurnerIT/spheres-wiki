import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

// Mock Astro virtual modules before importing content config
vi.mock("astro:content", () => ({
  defineCollection: (x: any) => x,
  z,
}));

vi.mock("astro/loaders", () => ({
  glob: (x: any) => x,
}));

// Now import entrySchema safely
import { entrySchema } from "../../src/content.config";
import { inferFromPath } from "../../src/lib/inferFromPath";
import { classifyArticleTopic } from "../../src/lib/pagesIndex";

function getFilesRecursively(
  dir: string,
  predicate = (file: string) => file.endsWith(".md"),
): string[] {
  const results: string[] = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat?.isDirectory()) {
      results.push(...getFilesRecursively(filePath, predicate));
    } else if (predicate(file)) {
      results.push(filePath);
    }
  }
  return results;
}

describe("Content Audit", () => {
  const contentDir = path.resolve(__dirname, "../../src/content");
  const spritePath = path.resolve(
    __dirname,
    "../../src/components/SVGSprite.astro",
  );

  const symbolIds = new Set<string>();

  if (fs.existsSync(spritePath)) {
    const spriteContent = fs.readFileSync(spritePath, "utf8");
    const symbolRegex = /<symbol\s+id="([^"]+)"/g;
    let match;
    while ((match = symbolRegex.exec(spriteContent)) !== null) {
      symbolIds.add(match[1]);
    }
  }

  it("complies with V8: the vector fallback exists", () => {
    expect(symbolIds.has("si-fallback")).toBe(true);
  });

  const iconDirectory = path.resolve(
    __dirname,
    "../../src/assets/spheres-icons",
  );
  for (const filename of fs.readdirSync(iconDirectory)) {
    if (/\.(webp|png)$/.test(filename)) {
      symbolIds.add(
        `si-${filename.replace(/\.[^.]+$/, "").replaceAll("_", "-")}`,
      );
    }
  }

  if (!fs.existsSync(contentDir)) {
    it("skips if content dir does not exist", () => {});
    return;
  }

  const mdFiles = getFilesRecursively(contentDir);

  it(`found some markdown files`, () => {
    expect(mdFiles.length).toBeGreaterThan(0);
  });

  it("contains only markdown and yaml files inside src/content", () => {
    const unexpectedFiles = getFilesRecursively(
      contentDir,
      (file) => file !== ".DS_Store",
    )
      .filter(
        (filePath) => !filePath.endsWith(".md") && !filePath.endsWith(".yaml"),
      )
      .map((filePath) => path.relative(contentDir, filePath));
    expect(unexpectedFiles).toEqual([]);
  });

  for (const filePath of mdFiles) {
    const relativePath = path.relative(contentDir, filePath);
    const fileSlug = path.basename(filePath, ".md");

    // Path format is: book-slug/type-dir/filename.md
    const pathParts = relativePath.split(path.sep);
    const bookSlug = pathParts[0];

    describe(`File: ${relativePath}`, () => {
      const fileContent = fs.readFileSync(filePath, "utf8");

      // Parse YAML frontmatter between --- and ---
      const frontmatterRegex = /^---\r?\n([\s\S]*?)\r?\n---/;
      const match = fileContent.match(frontmatterRegex);

      it("has valid frontmatter block", () => {
        expect(match).not.toBeNull();
      });

      if (!match) return;

      const yamlStr = match[1];
      let frontmatter: any = null;

      it("parses as valid YAML", () => {
        expect(() => {
          frontmatter = parseYaml(yamlStr);
        }).not.toThrow();
      });

      it("complies with V1: matches entrySchema", () => {
        if (!frontmatter) return;

        // Extract relative path inside the book directory
        const fileId = pathParts.slice(1).join("/");
        const inferred = inferFromPath(fileId);
        const merged = { ...inferred, ...frontmatter };

        const result = entrySchema.safeParse(merged);
        if (!result.success) {
          const errors = result.error.issues
            .map((e) => `${e.path.join(".")}: ${e.message}`)
            .join(", ");
          expect.fail(`Schema validation failed: ${errors}`);
        }
      });

      it("complies with V2: frontmatter ID matches filename", () => {
        if (!frontmatter) return;
        expect(frontmatter.id).toBe(fileSlug);
      });

      it("complies with V3: sourceBook matches the parent book slug", () => {
        if (!frontmatter) return;
        if (frontmatter.sourceBook !== undefined) {
          expect(frontmatter.sourceBook).toBe(bookSlug);
        }
      });

      const inferred = inferFromPath(pathParts.slice(1).join("/"));
      if (inferred.type === "sphere") {
        it("complies with V19: sphere icon has a raster asset or vector symbol", () => {
          // Parse within this test so filtered runs do not depend on the YAML test.
          const { icon } = parseYaml(yamlStr);
          const expectedSymbolId = `si-${icon.replaceAll("_", "-")}`;
          if (!symbolIds.has(expectedSymbolId)) {
            expect.fail(
              `Sphere icon "${icon}" resolved as "${expectedSymbolId}" has no raster asset or vector symbol`,
            );
          }
        });
      }
    });
  }
});

describe("Feat entry schema: optional summary field", () => {
  const baseFeat = {
    type: "feat",
    id: "example-feat",
    name: "Example Feat",
  };

  it("validates a feat entry with a summary string and retains the field", () => {
    const summary = "A one-line description of what this feat does.";
    const result = entrySchema.safeParse({ ...baseFeat, summary });
    expect(result.success).toBe(true);
    // Zod strips unknown keys silently, so success alone would pass even if
    // the schema never declared `summary` — assert the value is retained.
    if (result.success) {
      expect(result.data).toHaveProperty("summary", summary);
    }
  });

  it("validates a feat entry without a summary field", () => {
    const result = entrySchema.safeParse(baseFeat);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("summary");
    }
  });
});

function extractNormalizedBody(filePath: string): string {
  const content = fs.readFileSync(filePath, "utf8");
  const match = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  const body = match ? content.slice(match[0].length) : content;
  return body.replace(/\s+/g, " ").trim().toLowerCase();
}

function isArticleOrTalentPath(relativePath: string): boolean {
  return (
    relativePath.includes(`${path.sep}articles${path.sep}`) ||
    relativePath.includes(`${path.sep}talents${path.sep}`)
  );
}

function recordAuditedBody(
  relativePath: string,
  filePath: string,
  articlesBySystem: Map<string, string[]>,
  talents: Array<{ system: string; path: string; body: string }>,
): void {
  const inferred = inferFromPath(
    relativePath.split(path.sep).slice(1).join("/"),
  );
  const body = extractNormalizedBody(filePath);
  if (body.length < 150) return;

  const system = inferred.system ?? "shared";
  if (inferred.type === "article") {
    // Community example-build character sheets intentionally reprint
    // Special Abilities text verbatim for statblock reference.
    if (classifyArticleTopic(inferred.id ?? "") === "example-builds") return;
    const list = articlesBySystem.get(system) ?? [];
    list.push(body);
    articlesBySystem.set(system, list);
    return;
  }
  if (inferred.type === "talent") {
    talents.push({ system, path: relativePath, body });
  }
}

function collectArticleAndTalentBodies(contentDir: string) {
  const articlesBySystem = new Map<string, string[]>();
  const talents: Array<{ system: string; path: string; body: string }> = [];

  for (const filePath of getFilesRecursively(contentDir)) {
    const relativePath = path.relative(contentDir, filePath);
    if (!isArticleOrTalentPath(relativePath)) continue;
    recordAuditedBody(relativePath, filePath, articlesBySystem, talents);
  }
  return { articlesBySystem, talents };
}

describe("Issue #22: no talent body duplicates an article section", () => {
  it("prevents exact normalized body duplication between talent and article entries", () => {
    const contentDir = path.resolve(__dirname, "../../src/content");
    const { articlesBySystem, talents } =
      collectArticleAndTalentBodies(contentDir);

    const haystacks = new Map(
      [...articlesBySystem.entries()].map(([system, bodies]) => [
        system,
        bodies.join("\n"),
      ]),
    );

    const duplicates = talents
      .filter((talent) =>
        (haystacks.get(talent.system) ?? "").includes(talent.body),
      )
      .map((talent) => talent.path);

    expect(duplicates).toEqual([]);
  }, 15000);
});

describe("Issue #41: non-talent rules prose and companion archetypes stay out of talents/", () => {
  const contentDir = path.resolve(__dirname, "../../src/content");

  it("does not expose companion archetypes, advice prose, or morality subsections as talent files", () => {
    const disallowedTalentIds = new Set([
      "distinct-kin",
      "familiar",
      "guileful-companion",
      "martial-companion",
      "mindless",
      "unwilling",
      "warrior",
      "companion-details",
      "keep-it-moving",
      "roleplaying-a-companion",
      "summoning-and-calling",
      "too-many-companions",
      "death-sphere-as-evil",
      "death-sphere-as-lawful",
      "death-sphere-as-neutral",
      "fairy-rings",
      "traveling-through-faerie",
      "fervent-spell",
    ]);

    const found = getFilesRecursively(contentDir).filter((filePath) => {
      const rel = path.relative(contentDir, filePath);
      const inferred = inferFromPath(rel.split(path.sep).slice(1).join("/"));
      return (
        inferred.type === "talent" &&
        disallowedTalentIds.has(path.basename(filePath, ".md"))
      );
    });

    expect(found).toEqual([]);
  });

  it("retains moved Conjuration advice, Fallen Fey travel rules, and Fervent Spell feat on their proper surfaces", () => {
    const conjuration = fs.readFileSync(
      path.join(
        contentDir,
        "ultimate-spheres-of-power/power/spheres/conjuration/conjuration.md",
      ),
      "utf8",
    );
    expect(conjuration).toContain("### Companion Details");
    expect(conjuration).toContain("### Keep It Moving");
    expect(conjuration).toContain("### Roleplaying a Companion");

    const fallenFey = fs.readFileSync(
      path.join(
        contentDir,
        "ultimate-spheres-of-power/power/spheres/fallen-fey/fallen-fey.md",
      ),
      "utf8",
    );
    expect(fallenFey).toContain("## Fairy Rings");
    expect(fallenFey).toContain("## Traveling through Faerie");

    const summon = fs.readFileSync(
      path.join(
        contentDir,
        "ultimate-spheres-of-power/power/spheres/conjuration/talents/summon.md",
      ),
      "utf8",
    );
    expect(summon).toContain("#### Familiar");
    expect(summon).toContain("#### Guileful Companion");
    expect(summon).toContain("#### Unwilling");
  });
});
