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

function checkSingleBudget(distDir, matchingFiles, budget, failures, logger) {
  const sizes = [];
  let maxBytes = 0;
  let maxFile = "";

  for (const file of matchingFiles) {
    const bytes = fs.statSync(path.join(distDir, file)).size;
    sizes.push(bytes);
    if (bytes > maxBytes) {
      maxBytes = bytes;
      maxFile = file;
    }
    if (!budget.summaryOnly) {
      logger(
        `${budget.label}: ${(bytes / 1024).toFixed(1)} KiB / ${(budget.max / 1024).toFixed(1)} KiB — ${file}`,
      );
    }
    if (bytes > budget.max) {
      failures.push(`${file} is ${bytes} bytes; budget is ${budget.max}`);
    }
  }

  if (matchingFiles.length === 0) return 0;

  if (typeof budget.maxMedian === "number") {
    sizes.sort((a, b) => a - b);
    const median = sizes[Math.floor(sizes.length / 2)];
    if (median > budget.maxMedian) {
      failures.push(
        `${budget.label}: median is ${median} bytes across ${sizes.length} routes; median budget is ${budget.maxMedian}`,
      );
    }
    if (budget.summaryOnly) {
      logger(
        `${budget.label} (${sizes.length} routes): median ${(median / 1024).toFixed(1)} KiB / ${(budget.maxMedian / 1024).toFixed(1)} KiB, max ${(maxBytes / 1024).toFixed(1)} KiB / ${(budget.max / 1024).toFixed(1)} KiB — ${maxFile}`,
      );
    }
  } else if (budget.summaryOnly) {
    logger(
      `${budget.label} (${sizes.length} routes): max ${(maxBytes / 1024).toFixed(1)} KiB / ${(budget.max / 1024).toFixed(1)} KiB — ${maxFile}`,
    );
  }

  return matchingFiles.length;
}

function checkFileBudgets(distDir, allFiles, budgetList, failures, logger) {
  let checked = 0;
  for (const budget of budgetList) {
    checked += checkSingleBudget(
      distDir,
      allFiles.filter(budget.matches),
      budget,
      failures,
      logger,
    );
  }
  return checked;
}

function checkJsBudgets(distDir, routes, jsBudget, failures, logger) {
  const label = jsBudget.label ?? "Cold JS";
  for (const file of routes) {
    const fullPath = path.join(distDir, file);
    if (!fs.existsSync(fullPath)) continue;
    const payload = jsBudget.measure(
      fs.readFileSync(fullPath, "utf8"),
      distDir,
    );
    logger(
      `${label}: ${payload.moduleCount} modules (${payload.entryCount} entries), ${(payload.totalBytes / 1024).toFixed(1)} KiB / ${(jsBudget.maxTotalBytes / 1024).toFixed(1)} KiB — ${file}`,
    );
    if (payload.totalBytes > jsBudget.maxTotalBytes) {
      failures.push(
        `${file}: ${label.toLowerCase()} is ${payload.totalBytes} bytes; budget is ${jsBudget.maxTotalBytes}`,
      );
    }
    if (
      typeof jsBudget.maxModuleCount === "number" &&
      payload.moduleCount > jsBudget.maxModuleCount
    ) {
      failures.push(
        `${file}: ${label.toLowerCase()} loads ${payload.moduleCount} modules; budget is ${jsBudget.maxModuleCount}`,
      );
    }
  }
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
 * @typedef {{ label: string; max: number; maxMedian?: number; summaryOnly?: boolean; matches: (file: string) => boolean }} FileBudget
 * @typedef {{
 *   label?: string;
 *   measure: (html: string, distDir: string) => { count: number; bytes: number; images: Array<{ source: string; bytes: number }> };
 *   maxCount: number;
 *   maxTotalBytes: number;
 *   maxPerImageBytes: number;
 * }} ArtworkBudget
 * @typedef {{
 *   label?: string;
 *   measure: (html: string, distDir: string) => { entryCount: number; moduleCount: number; totalBytes: number };
 *   maxTotalBytes: number;
 *   maxModuleCount?: number;
 * }} JsBudget
 * @param {{
 *   distDir: string;
 *   budgets: FileBudget[];
 *   jsonBudgets?: FileBudget[];
 *   resolveImageRoutes?: ((htmlFiles: string[], budgets: FileBudget[]) => Iterable<string>) | null;
 *   imageBudget?: ArtworkBudget | null;
 *   resolveJsRoutes?: ((htmlFiles: string[], budgets: FileBudget[]) => Iterable<string>) | null;
 *   jsBudget?: JsBudget | null;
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
  resolveJsRoutes = null,
  jsBudget = null,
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
  if (jsBudget && resolveJsRoutes) {
    const routes = resolveJsRoutes(htmlFiles, budgets);
    checkJsBudgets(distDir, routes, jsBudget, failures, logger);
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
