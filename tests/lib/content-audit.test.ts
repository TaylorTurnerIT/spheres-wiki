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
import { entrySchema } from "../../sites/spheres/src/content.config";
import { inferFromPath } from "../../sites/spheres/src/spheres/lib/inferFromPath";
import { classifyArticleTopic } from "../../sites/spheres/src/spheres/lib/pagesIndex";

interface AuditedMarkdownFile {
  filePath: string;
  relativePath: string;
  fileSlug: string;
  bookSlug: string;
  inferred: ReturnType<typeof inferFromPath>;
  yamlStr: string | null;
  body: string;
  frontmatter: Record<string, any> | null;
  yamlError: string | null;
}

interface ContentAuditCache {
  exists: boolean;
  unexpectedFiles: string[];
  markdownFiles: AuditedMarkdownFile[];
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n)?/;
const MAX_REPORTED_VIOLATIONS = 50;

function walkContentDir(
  dir: string,
  contentDir: string,
  mdPaths: string[],
  unexpectedFiles: string[],
): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkContentDir(filePath, contentDir, mdPaths, unexpectedFiles);
      continue;
    }
    if (entry.name.endsWith(".md")) {
      mdPaths.push(filePath);
    } else if (entry.name !== ".DS_Store" && !entry.name.endsWith(".yaml")) {
      unexpectedFiles.push(path.relative(contentDir, filePath));
    }
  }
}

function parseMarkdownFile(
  filePath: string,
  contentDir: string,
): AuditedMarkdownFile {
  const relativePath = path.relative(contentDir, filePath);
  const fileSlug = path.basename(filePath, ".md");
  const pathParts = relativePath.split(path.sep);
  const bookSlug = pathParts[0];
  const inferred = inferFromPath(pathParts.slice(1).join("/"));
  const content = fs.readFileSync(filePath, "utf8");
  const match = content.match(FRONTMATTER_REGEX);

  if (!match) {
    return {
      filePath,
      relativePath,
      fileSlug,
      bookSlug,
      inferred,
      yamlStr: null,
      body: content,
      frontmatter: null,
      yamlError: null,
    };
  }

  const yamlStr = match[1];
  const body = content.slice(match[0].length);
  try {
    const parsed = parseYaml(yamlStr);
    return {
      filePath,
      relativePath,
      fileSlug,
      bookSlug,
      inferred,
      yamlStr,
      body,
      frontmatter: parsed ?? null,
      yamlError: null,
    };
  } catch (err) {
    return {
      filePath,
      relativePath,
      fileSlug,
      bookSlug,
      inferred,
      yamlStr,
      body,
      frontmatter: null,
      yamlError: err instanceof Error ? err.message : String(err),
    };
  }
}

function loadContentAuditCache(contentDir: string): ContentAuditCache {
  if (!fs.existsSync(contentDir)) {
    return { exists: false, unexpectedFiles: [], markdownFiles: [] };
  }
  const mdPaths: string[] = [];
  const unexpectedFiles: string[] = [];
  walkContentDir(contentDir, contentDir, mdPaths, unexpectedFiles);
  const markdownFiles = mdPaths.map((filePath) =>
    parseMarkdownFile(filePath, contentDir),
  );
  return { exists: true, unexpectedFiles, markdownFiles };
}

function loadSymbolIds(spritePath: string, iconDirectory: string): Set<string> {
  const symbolIds = new Set<string>();
  if (fs.existsSync(spritePath)) {
    const spriteContent = fs.readFileSync(spritePath, "utf8");
    const symbolRegex = /<symbol\s+id="([^"]+)"/g;
    let match;
    while ((match = symbolRegex.exec(spriteContent)) !== null) {
      symbolIds.add(match[1]);
    }
  }
  if (fs.existsSync(iconDirectory)) {
    for (const filename of fs.readdirSync(iconDirectory)) {
      if (/\.(webp|png)$/.test(filename)) {
        symbolIds.add(
          `si-${filename.replace(/\.[^.]+$/, "").replaceAll("_", "-")}`,
        );
      }
    }
  }
  return symbolIds;
}

function expectNoViolations(violations: string[], label: string): void {
  if (violations.length === 0) return;
  const preview = violations.slice(0, MAX_REPORTED_VIOLATIONS).join("\n");
  const remainder = violations.length - MAX_REPORTED_VIOLATIONS;
  const suffix =
    remainder > 0
      ? `\n... and ${remainder} more (${violations.length} total)`
      : "";
  expect.fail(
    `${label} (${violations.length} violation(s)):\n${preview}${suffix}`,
  );
}

function collectFrontmatterViolations(files: AuditedMarkdownFile[]): string[] {
  const violations: string[] = [];
  for (const file of files) {
    if (file.yamlStr === null) {
      violations.push(`${file.relativePath}: missing frontmatter block`);
    } else if (file.yamlError !== null) {
      violations.push(`${file.relativePath}: invalid YAML (${file.yamlError})`);
    }
  }
  return violations;
}

function collectSchemaViolations(files: AuditedMarkdownFile[]): string[] {
  const violations: string[] = [];
  for (const file of files) {
    if (!file.frontmatter) continue;
    const merged = { ...file.inferred, ...file.frontmatter };
    const result = entrySchema.safeParse(merged);
    if (!result.success) {
      const errors = result.error.issues
        .map((e) => `${e.path.join(".")}: ${e.message}`)
        .join(", ");
      violations.push(`${file.relativePath}: ${errors}`);
    }
  }
  return violations;
}

function collectIdViolations(files: AuditedMarkdownFile[]): string[] {
  const violations: string[] = [];
  for (const file of files) {
    if (!file.frontmatter) continue;
    if (file.frontmatter.id !== file.fileSlug) {
      violations.push(
        `${file.relativePath}: frontmatter id "${String(file.frontmatter.id)}" does not match filename "${file.fileSlug}"`,
      );
    }
  }
  return violations;
}

function collectSourceBookViolations(files: AuditedMarkdownFile[]): string[] {
  const violations: string[] = [];
  for (const file of files) {
    if (!file.frontmatter) continue;
    if (
      file.frontmatter.sourceBook !== undefined &&
      file.frontmatter.sourceBook !== file.bookSlug
    ) {
      violations.push(
        `${file.relativePath}: sourceBook "${String(file.frontmatter.sourceBook)}" does not match "${file.bookSlug}"`,
      );
    }
  }
  return violations;
}

function collectSphereIconViolations(
  files: AuditedMarkdownFile[],
  symbolIds: Set<string>,
): string[] {
  const violations: string[] = [];
  for (const file of files) {
    if (file.inferred.type !== "sphere" || file.yamlStr === null) continue;
    const icon = file.frontmatter?.icon;
    if (typeof icon !== "string" || icon.length === 0) {
      violations.push(`${file.relativePath}: sphere is missing icon field`);
      continue;
    }
    const expectedSymbolId = `si-${icon.replaceAll("_", "-")}`;
    if (!symbolIds.has(expectedSymbolId)) {
      violations.push(
        `${file.relativePath}: Sphere icon "${icon}" resolved as "${expectedSymbolId}" has no raster asset or vector symbol`,
      );
    }
  }
  return violations;
}

const contentDir = path.resolve(__dirname, "../../sites/spheres/src/content");
const spritePath = path.resolve(
  __dirname,
  "../../packages/spheres/src/components/SpheresSvgSprite.astro",
);
const iconDirectory = path.resolve(
  __dirname,
  "../../packages/spheres/src/assets/spheres-icons",
);
const symbolIds = loadSymbolIds(spritePath, iconDirectory);
const auditCache = loadContentAuditCache(contentDir);

describe("Content Audit", () => {
  it("complies with V8: the vector fallback exists", () => {
    expect(symbolIds.has("si-fallback")).toBe(true);
  });

  if (!auditCache.exists) {
    it("skips if content dir does not exist", () => {});
    return;
  }

  it("found some markdown files", () => {
    expect(auditCache.markdownFiles.length).toBeGreaterThan(0);
  });

  it("contains only markdown and yaml files inside src/content", () => {
    expectNoViolations(
      auditCache.unexpectedFiles,
      "Unexpected non-markdown/yaml files inside src/content",
    );
  });

  it("every markdown file has a valid frontmatter block and parses as valid YAML", () => {
    expectNoViolations(
      collectFrontmatterViolations(auditCache.markdownFiles),
      "Invalid frontmatter or YAML",
    );
  });

  it("complies with V1: every markdown entry matches entrySchema", () => {
    expectNoViolations(
      collectSchemaViolations(auditCache.markdownFiles),
      "Schema validation failed",
    );
  });

  it("complies with V2: every frontmatter ID matches filename", () => {
    expectNoViolations(
      collectIdViolations(auditCache.markdownFiles),
      "Frontmatter ID mismatch",
    );
  });

  it("complies with V3: every explicit sourceBook matches the parent book slug", () => {
    expectNoViolations(
      collectSourceBookViolations(auditCache.markdownFiles),
      "sourceBook mismatch",
    );
  });

  it("complies with V19: every sphere icon has a raster asset or vector symbol", () => {
    expectNoViolations(
      collectSphereIconViolations(auditCache.markdownFiles, symbolIds),
      "Missing sphere icon asset or symbol",
    );
  });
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

function isArticleOrTalentPath(relativePath: string): boolean {
  return (
    relativePath.includes(`${path.sep}articles${path.sep}`) ||
    relativePath.includes(`${path.sep}talents${path.sep}`)
  );
}

function recordAuditedBody(
  file: AuditedMarkdownFile,
  articlesBySystem: Map<string, string[]>,
  talents: Array<{ system: string; path: string; body: string }>,
): void {
  const body = file.body.replace(/\s+/g, " ").trim().toLowerCase();
  if (body.length < 150) return;

  const system = file.inferred.system ?? "shared";
  if (file.inferred.type === "article") {
    // Community example-build character sheets and casting-packages reference
    // intentionally reprint Special Abilities / talent text verbatim for statblock reference.
    if (
      classifyArticleTopic(file.inferred.id ?? "") === "example-builds" ||
      file.inferred.id === "casting-packages"
    )
      return;
    const list = articlesBySystem.get(system) ?? [];
    list.push(body);
    articlesBySystem.set(system, list);
    return;
  }
  if (file.inferred.type === "talent") {
    talents.push({ system, path: file.relativePath, body });
  }
}

function collectArticleAndTalentBodies(files: AuditedMarkdownFile[]) {
  const articlesBySystem = new Map<string, string[]>();
  const talents: Array<{ system: string; path: string; body: string }> = [];

  for (const file of files) {
    if (!isArticleOrTalentPath(file.relativePath)) continue;
    recordAuditedBody(file, articlesBySystem, talents);
  }
  return { articlesBySystem, talents };
}

describe("Issue #22: no talent body duplicates an article section", () => {
  it("prevents exact normalized body duplication between talent and article entries", () => {
    const { articlesBySystem, talents } = collectArticleAndTalentBodies(
      auditCache.markdownFiles,
    );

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

    const found = auditCache.markdownFiles
      .filter(
        (file) =>
          file.inferred.type === "talent" &&
          disallowedTalentIds.has(file.fileSlug),
      )
      .map((file) => file.filePath);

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
