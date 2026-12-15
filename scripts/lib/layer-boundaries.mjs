// Architecture layer import-boundary checker (Gate 1).
// Enforces directional isolation across .ts, .tsx, .astro, and .css files:
//   - src/core/**   may only import src/core/**, external packages, or virtual:wiki-config/*
//                   (never src/pf1e/**, src/spheres/**, src/config/**, legacy src/*, or astro:content)
//   - src/pf1e/**   may import src/core/** and src/pf1e/** (never src/spheres/** or src/config/**)
//   - src/spheres/** may import src/core/**, src/pf1e/**, src/spheres/**, and site modules
import fs from "node:fs";
import path from "node:path";

const IMPORT_PATTERNS = [
  /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?/g,
];

const CORE_FORBIDDEN_PREFIXES = [
  "src/pf1e/",
  "src/spheres/",
  "src/config/",
  "src/lib/",
  "src/components/",
  "src/layouts/",
  "src/pages/",
  "src/data/",
  "src/content/",
];

const PF1E_FORBIDDEN_PREFIXES = ["src/spheres/", "src/config/"];

function normalizePosix(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//, "");
}

function getLayer(relPath) {
  const normalized = normalizePosix(relPath);
  if (normalized.startsWith("src/core/")) return "core";
  if (normalized.startsWith("src/pf1e/")) return "pf1e";
  if (normalized.startsWith("src/spheres/")) return "spheres";
  return null;
}

function stripComments(source) {
  return source.replace(
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\n]*/g,
    (match) => {
      const first = match[0];
      if (first === '"' || first === "'" || first === "`") {
        return match;
      }
      return match.replace(/[^\n]/g, " ");
    },
  );
}

function resolveImportTarget(fromRelPath, specifier) {
  if (specifier.startsWith("@/")) {
    return `src/${specifier.slice(2)}`;
  }
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const fromDir = path.posix.dirname(normalizePosix(fromRelPath));
    return normalizePosix(path.posix.join(fromDir, specifier));
  }
  return null;
}

function lineNumberAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function extractImportSpecifiers(source) {
  const cleaned = stripComments(source);
  const found = [];
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(cleaned)) !== null) {
      found.push({
        specifier: match[1],
        line: lineNumberAt(cleaned, match.index),
      });
    }
  }
  return found;
}

function checkCoreImport(specifier, resolved) {
  if (specifier === "astro:content" || specifier.startsWith("astro:content/")) {
    return "src/core/ must not import `astro:content` (inject loaders from the site layer)";
  }
  if (specifier.includes("/src/content/")) {
    return "src/core/ must not reference `/src/content/` directly";
  }
  if (resolved) {
    const forbidden = CORE_FORBIDDEN_PREFIXES.find((prefix) =>
      resolved.startsWith(prefix),
    );
    if (forbidden) {
      return `src/core/ cannot import \`${specifier}\` (${forbidden} is above core)`;
    }
  }
  return null;
}

function checkPf1eImport(specifier, resolved) {
  if (!resolved) return null;
  const forbidden = PF1E_FORBIDDEN_PREFIXES.find((prefix) =>
    resolved.startsWith(prefix),
  );
  if (forbidden) {
    return `src/pf1e/ cannot import \`${specifier}\` (${forbidden} is site-specific)`;
  }
  return null;
}

export function findLayerBoundaryViolations(relPath, source) {
  const layer = getLayer(relPath);
  if (!layer || layer === "spheres") return [];

  const violations = [];
  const seen = new Set();
  for (const { specifier, line } of extractImportSpecifiers(source)) {
    const resolved = resolveImportTarget(relPath, specifier);
    const reason =
      layer === "core"
        ? checkCoreImport(specifier, resolved)
        : checkPf1eImport(specifier, resolved);
    if (!reason) continue;
    const key = `${line}:${specifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    violations.push(`${normalizePosix(relPath)}:${line}: ${reason}`);
  }

  if (layer === "core" && /\/src\/content\//.test(stripComments(source))) {
    const hasRefViolation = violations.some((v) => v.includes("/src/content/"));
    if (!hasRefViolation) {
      violations.push(
        `${normalizePosix(relPath)}: src/core/ must not reference \`/src/content/\` directly`,
      );
    }
  }

  return violations;
}

export function checkLayerBoundaries(files, rootDir) {
  const violations = [];
  for (const file of files) {
    const rel = normalizePosix(path.relative(rootDir, file));
    if (!getLayer(rel)) continue;
    const source = fs.readFileSync(file, "utf8");
    violations.push(...findLayerBoundaryViolations(rel, source));
  }
  return violations;
}
