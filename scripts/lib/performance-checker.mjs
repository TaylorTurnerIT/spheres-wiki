// Reusable post-build HTML, JSON, and artwork payload budget checker.
import fs from "node:fs";
import path from "node:path";

function collectFilesByExtension(dir, ext, relative = "") {
  const files = [];
  for (const entry of fs.readdirSync(path.join(dir, relative), {
    withFileTypes: true,
  })) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesByExtension(dir, ext, child));
    } else if (entry.name.endsWith(ext)) {
      files.push(child.replaceAll(path.sep, "/"));
    }
  }
  return files;
}

function checkFileBudgets(distDir, allFiles, budgetList, failures, logger) {
  let checked = 0;
  for (const budget of budgetList) {
    for (const file of allFiles.filter(budget.matches)) {
      checked += 1;
      const bytes = fs.statSync(path.join(distDir, file)).size;
      logger(
        `${budget.label}: ${(bytes / 1024).toFixed(1)} KiB / ${(budget.max / 1024).toFixed(1)} KiB — ${file}`,
      );
      if (bytes > budget.max) {
        failures.push(`${file} is ${bytes} bytes; budget is ${budget.max}`);
      }
    }
  }
  return checked;
}

function checkArtworkBudgets(distDir, routes, imageBudget, failures, logger) {
  const label = imageBudget.label ?? "Artwork";
  for (const file of routes) {
    const fullPath = path.join(distDir, file);
    if (!fs.existsSync(fullPath)) continue;
    const artwork = imageBudget.measure(
      fs.readFileSync(fullPath, "utf8"),
      distDir,
    );
    logger(
      `${label}: ${artwork.count} image URLs, ${artwork.bytes} bytes — ${file}`,
    );
    if (
      artwork.count > imageBudget.maxCount ||
      artwork.bytes > imageBudget.maxTotalBytes
    ) {
      failures.push(
        `${file}: ${label.toLowerCase()} exceeds ${imageBudget.maxCount} image URLs or ${imageBudget.maxTotalBytes.toLocaleString("en-US")} bytes`,
      );
    }
    for (const image of artwork.images) {
      if (image.bytes > imageBudget.maxPerImageBytes) {
        failures.push(
          `${file}: ${image.source} exceeds the ${imageBudget.maxPerImageBytes.toLocaleString("en-US")}-byte ${label.toLowerCase()} image budget`,
        );
      }
    }
  }
}

/**
 * @typedef {{ label: string; max: number; matches: (file: string) => boolean }} FileBudget
 * @typedef {{
 *   label?: string;
 *   measure: (html: string, distDir: string) => { count: number; bytes: number; images: Array<{ source: string; bytes: number }> };
 *   maxCount: number;
 *   maxTotalBytes: number;
 *   maxPerImageBytes: number;
 * }} ArtworkBudget
 * @param {{
 *   distDir: string;
 *   budgets: FileBudget[];
 *   jsonBudgets?: FileBudget[];
 *   resolveImageRoutes?: ((htmlFiles: string[], budgets: FileBudget[]) => Iterable<string>) | null;
 *   imageBudget?: ArtworkBudget | null;
 *   requireHtmlMatches?: boolean;
 *   requireJsonMatches?: boolean;
 *   logger?: (line: string) => void;
 * }} options
 */
export function runPerformanceCheck({
  distDir,
  budgets,
  jsonBudgets = [],
  resolveImageRoutes = null,
  imageBudget = null,
  requireHtmlMatches = true,
  requireJsonMatches = jsonBudgets.length > 0,
  logger = console.log,
}) {
  if (!fs.existsSync(distDir)) {
    throw new Error(
      "dist/ is missing; run astro build before the performance check",
    );
  }

  const htmlFiles = collectFilesByExtension(distDir, ".html");
  const jsonFiles = collectFilesByExtension(distDir, ".json");
  const failures = [];
  const checkedHtml = checkFileBudgets(
    distDir,
    htmlFiles,
    budgets,
    failures,
    logger,
  );
  const checkedJson = checkFileBudgets(
    distDir,
    jsonFiles,
    jsonBudgets,
    failures,
    logger,
  );

  if (requireHtmlMatches && checkedHtml === 0) {
    throw new Error("No budgeted HTML routes were found");
  }
  if (requireJsonMatches && checkedJson === 0) {
    throw new Error("No budgeted JSON payloads were found");
  }

  if (imageBudget && resolveImageRoutes) {
    const routes = resolveImageRoutes(htmlFiles, budgets);
    checkArtworkBudgets(distDir, routes, imageBudget, failures, logger);
  }

  return { checkedHtml, checkedJson, failures };
}

/**
 * Convenience wrapper matching the `verify*` portable verification pack API (Gate C5).
 *
 * @public
 * @param {string} distDir
 * @param {FileBudget[]} budgets
 * @param {Omit<Parameters<typeof runPerformanceCheck>[0], "distDir" | "budgets">} [options]
 */
export function verifyPerformanceBudgets(distDir, budgets, options = {}) {
  const result = runPerformanceCheck({ distDir, budgets, ...options });
  return {
    passed: result.failures.length === 0,
    ...result,
  };
}
