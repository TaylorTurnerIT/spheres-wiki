#!/usr/bin/env bun
// Detect talents/feats tagged (Dual Sphere) on the old wiki that are missing
// the dualSphere field in the current codebase (V58).
// Only the old wiki's explicit labeling defines dual-sphere status — prerequisite
// text is not authoritative for this determination.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { normalizeEntryData } from "../sites/spheres/src/spheres/lib/entryNormalization.ts";
import { loadBookMeta } from "./lib/book-meta.mjs";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const DEFAULT_EXPECTED_PATH = path.resolve(
  __dirname,
  "../sites/spheres/src/config/expected-dual-spheres.json",
);

function parseEntryFrontmatter(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  try {
    const parsed = parseYaml(match[1]);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function normalizeEntryName(name) {
  return String(name ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"');
}

/**
 * Scan `contentDir` using canonical path normalization (V26) and return any
 * talents/feats present in `expected-dual-spheres.json` that lack `dualSphere`.
 */
export function checkCrossSphereEntries(
  contentDir = DEFAULT_CONTENT_DIR,
  expectedFilePath = DEFAULT_EXPECTED_PATH,
) {
  const expected = new Set(
    JSON.parse(fs.readFileSync(expectedFilePath, "utf8")),
  );
  const bookMeta = loadBookMeta(contentDir);
  const allFiles = getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  });

  const missing = [];
  let checkedCount = 0;

  for (const filePath of allFiles) {
    const relPath = path
      .relative(contentDir, filePath)
      .replaceAll(path.sep, "/");
    if (!relPath.includes("/talents/") && !relPath.includes("/feats/")) {
      continue;
    }

    const fm = parseEntryFrontmatter(filePath);
    if (!fm) continue;

    const [sourceBook, ...entryParts] = relPath.split("/");
    const entryId = entryParts.join("/").replace(/\.md$/i, "");
    const normalized = normalizeEntryData(
      fm,
      entryId,
      bookMeta.get(sourceBook)?.system,
    );
    if (normalized.type !== "talent" && normalized.type !== "feat") continue;
    if (!normalized.sphere) continue;

    checkedCount += 1;
    const entryName = normalizeEntryName(normalized.name);
    const key = `${normalized.sphere}::${entryName.toLowerCase()}`;
    if (!expected.has(key)) continue;

    // The dual-sphere tag is auto-derived from the dualSphere field — never in frontmatter.
    if (!normalized.dualSphere) {
      missing.push({
        relPath,
        name: entryName,
        sphere: String(normalized.sphere),
        type: String(normalized.type),
        key,
      });
    }
  }

  return {
    passed: missing.length === 0,
    expectedCount: expected.size,
    checkedCount,
    missing,
  };
}

function main() {
  const result = checkCrossSphereEntries();
  console.log(
    `Expected dual-spheres: ${result.expectedCount} entries loaded (${result.checkedCount} talents/feats checked).`,
  );

  if (!result.passed) {
    for (const item of result.missing) {
      console.error(
        `Missing dualSphere: "${item.name}" (${item.relPath}) — tagged (Dual Sphere) on old wiki but no dualSphere field`,
      );
    }
    console.error("\nDual Sphere check FAILED.");
    process.exit(1);
  }

  console.log(
    "Dual Sphere check passed — all old-wiki (Dual Sphere) entries have dualSphere field.",
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main();
}
