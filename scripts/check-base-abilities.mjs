#!/usr/bin/env node
// Check that all tier:"base" talent entries have a matching [TalentName] marker
// in their parent sphere's body (V31, V56). Missing markers mean the base ability
// won't render on the sphere page.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { inferFromPath } from "../sites/spheres/src/spheres/lib/inferFromPath.ts";
import { loadBookMeta } from "./lib/book-meta.mjs";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const contentDir = path.resolve(__dirname, "../sites/spheres/src/content");

export function sphereScopeKey(edition, system, sphereId) {
  return `${edition ?? ""}::${system ?? ""}::${sphereId}`;
}

function normalizeQuotes(text) {
  return text.replace(/[\u2018\u2019\u201C\u201D]/g, "'");
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasBaseAbilityMarker(body, talent) {
  const cleanName = normalizeQuotes(talent.name);
  const cleanBody = normalizeQuotes(body);
  const markerRegex = new RegExp(`\\[${escapeRegExp(cleanName)}\\]`, "i");
  if (markerRegex.test(body) || markerRegex.test(cleanBody)) return true;

  const slugMarker = talent.id.replace(/-/g, " ");
  const slugRegex = new RegExp(`\\[${escapeRegExp(slugMarker)}\\]`, "i");
  return slugRegex.test(body) || slugRegex.test(cleanBody);
}

function lookupSphereBody(sphereBodies, talent) {
  const exact = sphereBodies.get(
    sphereScopeKey(talent.edition, talent.system, talent.sphere),
  );
  if (exact) return exact;
  if (!talent.edition) {
    return sphereBodies.get(
      sphereScopeKey("ultimate", talent.system, talent.sphere),
    );
  }
  return undefined;
}

export function verifyBaseAbilityMarkers(sphereBodies, baseTalents) {
  const errors = [];
  for (const talent of baseTalents) {
    const sphere = lookupSphereBody(sphereBodies, talent);
    if (!sphere) {
      const scopeLabel = [talent.system, talent.edition]
        .filter(Boolean)
        .join("/");
      const scopeSuffix = scopeLabel ? ` (${scopeLabel})` : "";
      errors.push(
        `Base talent "${talent.id}" (${talent.filePath}) references sphere "${talent.sphere}"${scopeSuffix} which has no body file.`,
      );
      continue;
    }

    if (!hasBaseAbilityMarker(sphere.body, talent)) {
      const cleanName = normalizeQuotes(talent.name);
      errors.push(
        `Base talent "${talent.name}" (${talent.filePath}) has no [${cleanName}] marker in sphere body (${sphere.filePath})`,
      );
    }
  }
  return errors;
}

function inferSphereFromSegments(filePath) {
  const parts = filePath.split(path.sep);
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "spheres") return parts[i + 1];
  }
  return undefined;
}

function resolveEffectiveEdition(system, frontmatterEdition, bookEdition) {
  if (system !== "power") return "";
  return frontmatterEdition ?? bookEdition ?? "";
}

function parseFrontmatterAndBody(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  try {
    const frontmatter = parseYaml(match[1]);
    if (!frontmatter) return null;
    return {
      frontmatter,
      body: content.substring(match.index + match[0].length),
    };
  } catch {
    return null;
  }
}

function readFilteredSphereContent(filePath, normalizedRel) {
  if (!normalizedRel.includes("/spheres/")) return null;
  const content = fs.readFileSync(filePath, "utf8");
  if (normalizedRel.includes("/talents/") && !content.includes("base")) {
    return null;
  }
  return content;
}

function parseEntryFile(filePath, rootDir, bookMeta) {
  const relPath = path.relative(rootDir, filePath);
  const content = readFilteredSphereContent(
    filePath,
    relPath.replaceAll(path.sep, "/"),
  );
  if (!content) return null;

  const parsed = parseFrontmatterAndBody(content);
  if (!parsed) return null;

  const parts = relPath.split(path.sep);
  const bookSlug = parts[0];
  const inferred = inferFromPath(parts.slice(1).join("/"));
  const meta = bookMeta.get(bookSlug) ?? {};
  const entryType = parsed.frontmatter.type ?? inferred.type;
  const system =
    inferred.system ?? parsed.frontmatter.system ?? meta.system ?? "";
  const edition = resolveEffectiveEdition(
    system,
    parsed.frontmatter.edition,
    meta.edition,
  );

  return {
    frontmatter: parsed.frontmatter,
    inferred,
    entryType,
    system,
    edition,
    body: parsed.body,
    relPath,
    filePath,
  };
}

function recordSphereEntry(parsed, sphereBodies) {
  const sphereId = parsed.frontmatter.id ?? parsed.inferred.id;
  if (!sphereId) return;
  sphereBodies.set(sphereScopeKey(parsed.edition, parsed.system, sphereId), {
    body: parsed.body,
    filePath: parsed.relPath,
  });
}

function recordBaseTalentEntry(parsed, baseTalents) {
  const sphere =
    parsed.frontmatter.sphere ??
    parsed.inferred.sphere ??
    inferSphereFromSegments(parsed.filePath);
  if (!sphere) return;
  baseTalents.push({
    id: parsed.frontmatter.id ?? parsed.inferred.id,
    name: parsed.frontmatter.name,
    sphere,
    system: parsed.system,
    edition: parsed.edition,
    filePath: parsed.relPath,
  });
}

function collectBaseAbilityData(rootDir) {
  const bookMeta = loadBookMeta(rootDir);
  const allFiles = getMarkdownFilesRecursively(rootDir, {
    skipQuarantine: true,
  });
  const sphereBodies = new Map();
  const baseTalents = [];

  for (const filePath of allFiles) {
    const parsed = parseEntryFile(filePath, rootDir, bookMeta);
    if (!parsed) continue;
    if (parsed.entryType === "sphere") {
      recordSphereEntry(parsed, sphereBodies);
    } else if (
      parsed.entryType === "talent" &&
      parsed.frontmatter.tier === "base"
    ) {
      recordBaseTalentEntry(parsed, baseTalents);
    }
  }

  return { sphereBodies, baseTalents };
}

function main() {
  if (!fs.existsSync(contentDir)) {
    console.log("Content directory does not exist.");
    process.exit(0);
  }

  const { sphereBodies, baseTalents } = collectBaseAbilityData(contentDir);
  const errors = verifyBaseAbilityMarkers(sphereBodies, baseTalents);

  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    console.error("\nBase ability marker check FAILED.");
    process.exit(1);
  }

  console.log(
    `Base ability check passed. ${baseTalents.length} base talents verified.`,
  );
  process.exit(0);
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
