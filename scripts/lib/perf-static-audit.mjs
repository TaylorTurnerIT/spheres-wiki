// Static dist/ payload distribution auditor, budget evaluator, and Markdown reporter.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  checkCeiling,
  formatBytes,
  formatDeltaPct,
  formatMs,
  summarizeSeries,
} from "./perf-stats-math.mjs";

const SYSTEMS = new Set(["power", "might", "guile", "champions"]);
const BROWSE_CATALOG_ROOTS = new Set([
  "feats",
  "magic-items",
  "archetypes",
  "tags",
  "prestige-classes",
  "pages",
]);
const DEDICATED_GUIDE_SEGS = new Set([
  "how-to-build-spherecaster",
  "using-spheres-of-power",
]);
const TRADITION_ENTRY_SEGS = new Set(["boons", "drawbacks", "traditions"]);
const RESERVED_SYS_SEGS = new Set([
  "articles",
  "classes",
  "feats",
  "magic-items",
  "casting-traditions",
  "how-to-build-spherecaster",
  "using-spheres-of-power",
]);

const ROUTE_CLASSES = [
  "all",
  "home",
  "systemHub",
  "sphere",
  "class",
  "entryDetail",
  "browseCatalog",
  "article",
  "store",
  "search",
  "meta",
];

const DEFAULT_REPRESENTATIVE_ROUTES = [
  "/",
  "/power/",
  "/power/alteration/",
  "/power/classes/shifter/",
  "/power/casting-traditions/",
  "/feats/",
  "/magic-items/",
  "/archetypes/",
  "/store/",
  "/search/",
  "/power/alteration/size-change/",
];

const KEY_JSON_ENDPOINTS = [
  "link-index.json",
  "feats/search-text.json",
  "magic-items/search-text.json",
  "feats/data.json",
  "magic-items/data.json",
  "archetypes/data.json",
  "search/data.json",
  "search/quick-manifest.json",
  "power/casting-traditions/builder-data.json",
  "power/casting-traditions/builder-bodies.json",
];

const EXEC_SCRIPT_TYPES = new Set([
  "",
  "text/javascript",
  "application/javascript",
  "module",
]);
const SERIES_BUDGET_KEYS = ["p50", "p90", "p95", "p99", "max", "mean", "total"];
const COLD_LOAD_BYTE_KEYS = ["jsRaw", "jsGz", "cssRaw", "cssGz"];
const COLD_LOAD_COUNT_KEYS = ["jsModules", "jsDepth", "cssFiles"];

const SCRIPT_TAG_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const SVG_TAG_RE = /<svg\b[^>]*>[\s\S]*?<\/svg>/gi;
const STYLE_TAG_RE = /<style\b[^>]*>[\s\S]*?<\/style>/gi;
const LINK_TAG_RE = /<link\b([^>]*)>/gi;

const ATTR_SRC_RE = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const ATTR_HREF_RE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const ATTR_TYPE_RE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const ATTR_REL_RE = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const ATTR_MEDIA_RE = /\bmedia\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

const STATIC_JS_IMPORT_RE =
  /(?:^|[;}\n]|\*\/)\s*(?:import|export)\b[^"'`();]*?\bfrom\s*["']([^"']+\.(?:m?js))["']|(?:^|[;}\n]|\*\/)\s*import\s*["']([^"']+\.(?:m?js))["']/gm;
const CSS_IMPORT_RE = /@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?/g;

function gzipBytes(buf) {
  return zlib.gzipSync(buf, { level: 6 }).byteLength;
}

function compareStrings(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function walkDistFiles(rootDir, currentDir = rootDir, out = []) {
  const entries = fs
    .readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => compareStrings(a.name, b.name));
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkDistFiles(rootDir, full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, full).split(path.sep).join("/");
      out.push({ full, rel, ext: path.extname(entry.name).toLowerCase() });
    }
  }
  return out;
}

function routeFromRelHtml(relPath) {
  if (relPath === "index.html") return "/";
  if (relPath.endsWith("/index.html")) {
    return `/${relPath.slice(0, -10)}`;
  }
  return `/${relPath}`;
}

function relHtmlFromRoute(route) {
  if (route === "/") return "index.html";
  const trimmed = route.replace(/^\/|\/$/g, "");
  return trimmed.endsWith(".html") ? trimmed : `${trimmed}/index.html`;
}

function classifySystemRoute(segs) {
  const [, s1, s2] = segs;
  if (s1 === "articles" || DEDICATED_GUIDE_SEGS.has(s1)) return "article";
  if (s1 === "casting-traditions") {
    return TRADITION_ENTRY_SEGS.has(s2) ? "entryDetail" : "article";
  }
  if (s1 === "classes") {
    return segs.length === 3 ? "class" : "entryDetail";
  }
  if (s1 === "feats" || s1 === "magic-items") return "entryDetail";
  return segs.length === 2 ? "sphere" : "entryDetail";
}

function classifyHtmlRoute(relPath) {
  if (relPath === "index.html") return "home";
  const parts = relPath.split("/");
  const segs = parts.at(-1) === "index.html" ? parts.slice(0, -1) : parts;
  if (segs.length === 1) {
    const s0 = segs[0];
    if (SYSTEMS.has(s0)) return "systemHub";
    if (s0 === "store") return "store";
    if (s0 === "search") return "search";
    if (BROWSE_CATALOG_ROOTS.has(s0)) return "browseCatalog";
    return "meta";
  }
  if (segs[0] === "tags") return "browseCatalog";
  if (segs[0] === "articles") return "article";
  if (SYSTEMS.has(segs[0])) return classifySystemRoute(segs);
  return "meta";
}

function extractAttr(attrs, regex) {
  const match = regex.exec(attrs);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? "";
}

function sumMatchBytes(html, regex) {
  let total = 0;
  for (const match of html.matchAll(regex)) {
    total += Buffer.byteLength(match[0], "utf8");
  }
  return total;
}

function measureInlineBoilerplate(html) {
  let execScript = 0;
  let jsonScript = 0;
  for (const match of html.matchAll(SCRIPT_TAG_RE)) {
    const attrs = match[1];
    if (extractAttr(attrs, ATTR_SRC_RE) !== null) continue;
    const type = (extractAttr(attrs, ATTR_TYPE_RE) ?? "").trim().toLowerCase();
    const bytes = Buffer.byteLength(match[0], "utf8");
    if (type === "application/json") {
      jsonScript += bytes;
    } else if (EXEC_SCRIPT_TYPES.has(type)) {
      execScript += bytes;
    }
  }
  return {
    execScript,
    jsonScript,
    inlineSvg: sumMatchBytes(html, SVG_TAG_RE),
    inlineStyle: sumMatchBytes(html, STYLE_TAG_RE),
  };
}

function scanStaticJsImports(code) {
  const results = [];
  for (const match of code.matchAll(STATIC_JS_IMPORT_RE)) {
    const spec = match[1] ?? match[2];
    if (spec) results.push(spec);
  }
  return results;
}

function scanCssImports(css) {
  const results = [];
  for (const match of css.matchAll(CSS_IMPORT_RE)) {
    if (match[1]) results.push(match[1]);
  }
  return results;
}

function resolveDistAsset(specifier, fromRel, resolvedDist) {
  if (/^(?:https?:|data:|\/\/)/i.test(specifier)) return null;
  const clean = specifier.split(/[?#]/, 1)[0];
  if (!clean) return null;
  const rel = clean.startsWith("/")
    ? clean.replace(/^\/+/, "")
    : path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), clean));
  const abs = path.resolve(resolvedDist, rel);
  if (!abs.startsWith(`${resolvedDist}${path.sep}`)) return null;
  return rel;
}

function getAssetMeta(resolvedDist, distRel, cache) {
  if (cache.has(distRel)) return cache.get(distRel);
  const fullPath = path.resolve(resolvedDist, distRel);
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    cache.set(distRel, null);
    return null;
  }
  const buf = fs.readFileSync(fullPath);
  const ext = path.extname(distRel).toLowerCase();
  let staticImports = [];
  if (ext === ".js" || ext === ".mjs") {
    staticImports = scanStaticJsImports(buf.toString("utf8"));
  } else if (ext === ".css") {
    staticImports = scanCssImports(buf.toString("utf8"));
  }
  const meta = {
    distRel,
    raw: buf.byteLength,
    gz: gzipBytes(buf),
    staticImports,
  };
  cache.set(distRel, meta);
  return meta;
}

function traverseAssetGraph(entrySpecifiers, fromRel, resolvedDist, cache) {
  const depths = new Map();
  const queue = [];

  for (const spec of entrySpecifiers) {
    const resolved = resolveDistAsset(spec, fromRel, resolvedDist);
    if (resolved && !depths.has(resolved)) {
      depths.set(resolved, 1);
      queue.push(resolved);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    const currentDepth = depths.get(current);
    const meta = getAssetMeta(resolvedDist, current, cache);
    if (!meta) continue;
    for (const nextSpec of meta.staticImports) {
      const next = resolveDistAsset(nextSpec, current, resolvedDist);
      if (next && !depths.has(next)) {
        depths.set(next, currentDepth + 1);
        queue.push(next);
      }
    }
  }

  let raw = 0;
  let gz = 0;
  let count = 0;
  let depth = 0;
  for (const [distRel, wave] of depths.entries()) {
    const meta = getAssetMeta(resolvedDist, distRel, cache);
    if (!meta) continue;
    raw += meta.raw;
    gz += meta.gz;
    count += 1;
    if (wave > depth) depth = wave;
  }
  return { raw, gz, count, depth };
}

function extractHtmlColdRefs(html) {
  const jsEntries = [];
  for (const match of html.matchAll(SCRIPT_TAG_RE)) {
    const attrs = match[1];
    const type = (extractAttr(attrs, ATTR_TYPE_RE) ?? "").trim().toLowerCase();
    if (type !== "module") continue;
    const src = extractAttr(attrs, ATTR_SRC_RE);
    if (src) {
      jsEntries.push(src);
    } else if (match[2].trim()) {
      jsEntries.push(...scanStaticJsImports(match[2]));
    }
  }

  const cssEntries = [];
  for (const match of html.matchAll(LINK_TAG_RE)) {
    const attrs = match[1];
    const rel = (extractAttr(attrs, ATTR_REL_RE) ?? "").toLowerCase();
    if (!rel.split(/\s+/).includes("stylesheet")) continue;
    const media = (extractAttr(attrs, ATTR_MEDIA_RE) ?? "")
      .trim()
      .toLowerCase();
    if (media === "print") continue;
    const href = extractAttr(attrs, ATTR_HREF_RE);
    if (href) cssEntries.push(href);
  }
  return { jsEntries, cssEntries };
}

function analyzeColdLoadRoute(route, resolvedDist, cache) {
  const rel = relHtmlFromRoute(route);
  const fullPath = path.resolve(resolvedDist, rel);
  const buf = fs.readFileSync(fullPath);
  const html = buf.toString("utf8");
  const { jsEntries, cssEntries } = extractHtmlColdRefs(html);
  const jsGraph = traverseAssetGraph(jsEntries, rel, resolvedDist, cache);
  const cssGraph = traverseAssetGraph(cssEntries, rel, resolvedDist, cache);
  return {
    route,
    htmlRaw: buf.byteLength,
    htmlGz: gzipBytes(buf),
    jsRaw: jsGraph.raw,
    jsGz: jsGraph.gz,
    jsModules: jsGraph.count,
    jsDepth: jsGraph.depth,
    cssRaw: cssGraph.raw,
    cssGz: cssGraph.gz,
    cssFiles: cssGraph.count,
  };
}

function findFallbackTalentRoute(htmlFiles) {
  for (const { rel } of htmlFiles) {
    const parts = rel.split("/");
    if (parts.length !== 4 || parts[3] !== "index.html") continue;
    if (SYSTEMS.has(parts[0]) && !RESERVED_SYS_SEGS.has(parts[1])) {
      return routeFromRelHtml(rel);
    }
  }
  return null;
}

function resolveRepresentativeRoutes(resolvedDist, htmlFiles, customRoutes) {
  const candidates = customRoutes ?? DEFAULT_REPRESENTATIVE_ROUTES;
  const routes = [];
  const seen = new Set();
  for (const route of candidates) {
    const full = path.resolve(resolvedDist, relHtmlFromRoute(route));
    if (fs.existsSync(full) && !seen.has(route)) {
      seen.add(route);
      routes.push(route);
    }
  }
  if (!customRoutes && !seen.has("/power/alteration/size-change/")) {
    const fallback = findFallbackTalentRoute(htmlFiles);
    if (fallback && !seen.has(fallback)) routes.push(fallback);
  }
  return routes;
}

function collectHtmlAudit(htmlFiles) {
  const rawByClass = Object.fromEntries(ROUTE_CLASSES.map((key) => [key, []]));
  const gzByClass = Object.fromEntries(ROUTE_CLASSES.map((key) => [key, []]));
  const bpExec = [];
  const bpJson = [];
  const bpSvg = [];
  const bpStyle = [];
  const records = [];

  for (const { full, rel } of htmlFiles) {
    const buf = fs.readFileSync(full);
    const raw = buf.byteLength;
    const gz = gzipBytes(buf);
    const routeClass = classifyHtmlRoute(rel);
    const bp = measureInlineBoilerplate(buf.toString("utf8"));

    rawByClass.all.push(raw);
    gzByClass.all.push(gz);
    rawByClass[routeClass].push(raw);
    gzByClass[routeClass].push(gz);

    bpExec.push(bp.execScript);
    bpJson.push(bp.jsonScript);
    bpSvg.push(bp.inlineSvg);
    bpStyle.push(bp.inlineStyle);

    records.push({ route: routeFromRelHtml(rel), routeClass, raw, gz });
  }

  const byClass = Object.fromEntries(
    ROUTE_CLASSES.map((key) => [
      key,
      {
        raw: summarizeSeries(rawByClass[key]),
        gz: summarizeSeries(gzByClass[key]),
      },
    ]),
  );

  records.sort((a, b) => b.raw - a.raw || compareStrings(a.route, b.route));

  return {
    html: {
      totalRaw: byClass.all.raw.total,
      totalGz: byClass.all.gz.total,
      byClass,
      topByRaw: records.slice(0, 10),
    },
    boilerplate: {
      execScript: summarizeSeries(bpExec),
      jsonScript: summarizeSeries(bpJson),
      inlineSvg: summarizeSeries(bpSvg),
      inlineStyle: summarizeSeries(bpStyle),
    },
  };
}

function collectJsonAudit(jsonFiles, keyEndpoints) {
  const endpointSet = new Set(keyEndpoints);
  const allRaws = [];
  const allGzs = [];
  const endpoints = {};

  for (const { full, rel } of jsonFiles) {
    const buf = fs.readFileSync(full);
    const raw = buf.byteLength;
    const gz = gzipBytes(buf);
    allRaws.push(raw);
    allGzs.push(gz);
    if (endpointSet.has(rel)) {
      endpoints[rel] = { raw, gz };
    }
  }

  return {
    allRaw: summarizeSeries(allRaws),
    allGz: summarizeSeries(allGzs),
    endpoints,
  };
}

function summarizeColdLoadMax(routesMap) {
  const max = {
    jsRaw: 0,
    jsGz: 0,
    jsModules: 0,
    jsDepth: 0,
    cssRaw: 0,
    cssGz: 0,
    cssFiles: 0,
  };
  for (const metrics of Object.values(routesMap)) {
    for (const key of Object.keys(max)) {
      if (metrics[key] > max[key]) max[key] = metrics[key];
    }
  }
  return max;
}

/**
 * Audit a built static `dist/` directory and return a deterministic payload
 * distribution report covering HTML classes, cold-load JS/CSS graphs, inline
 * boilerplate, and JSON endpoints.
 *
 * @param {string} distDir
 * @param {{ representativeRoutes?: string[]; jsonEndpoints?: string[] }} [options]
 */
export function auditStaticDist(distDir, options = {}) {
  const resolvedDist = path.resolve(distDir);
  if (!fs.existsSync(resolvedDist)) {
    throw new Error(`dist directory not found: ${resolvedDist}`);
  }
  const startedAt = performance.now();
  const allFiles = walkDistFiles(resolvedDist);
  const htmlFiles = allFiles.filter((file) => file.ext === ".html");
  const jsonFiles = allFiles.filter((file) => file.ext === ".json");

  const { html, boilerplate } = collectHtmlAudit(htmlFiles);
  const routes = resolveRepresentativeRoutes(
    resolvedDist,
    htmlFiles,
    options.representativeRoutes,
  );
  const assetCache = new Map();
  const coldLoadRoutes = {};
  for (const route of routes) {
    coldLoadRoutes[route] = analyzeColdLoadRoute(
      route,
      resolvedDist,
      assetCache,
    );
  }

  const json = collectJsonAudit(
    jsonFiles,
    options.jsonEndpoints ?? KEY_JSON_ENDPOINTS,
  );

  return {
    meta: {
      distDir: resolvedDist,
      percentileMethod: "R-7",
      gzipLevel: 6,
      htmlCount: htmlFiles.length,
      jsonCount: jsonFiles.length,
      elapsedMs: Number((performance.now() - startedAt).toFixed(2)),
    },
    html,
    coldLoad: {
      routes: coldLoadRoutes,
      max: summarizeColdLoadMax(coldLoadRoutes),
    },
    boilerplate,
    json,
  };
}

function recordCeiling(state, label, actual, limit, formatter) {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return;
  state.checkedCount += 1;
  const violation = checkCeiling(label, actual, limit, formatter);
  if (violation) state.failures.push(violation);
}

function checkSeriesBudgets(state, prefix, series, limits, formatter) {
  if (!series || !limits) return;
  for (const stat of SERIES_BUDGET_KEYS) {
    recordCeiling(
      state,
      `${prefix}.${stat}`,
      series[stat],
      limits[stat],
      formatter,
    );
  }
}

function evaluateHtmlBudgets(state, htmlReport, htmlBudgets) {
  if (!htmlBudgets) return;
  recordCeiling(
    state,
    "html.totalRaw",
    htmlReport.totalRaw,
    htmlBudgets.totalRaw,
    formatBytes,
  );
  recordCeiling(
    state,
    "html.totalGz",
    htmlReport.totalGz,
    htmlBudgets.totalGz,
    formatBytes,
  );
  for (const [routeClass, limits] of Object.entries(
    htmlBudgets.byClass ?? {},
  )) {
    const actual = htmlReport.byClass[routeClass];
    if (!actual) continue;
    checkSeriesBudgets(
      state,
      `html.${routeClass}.raw`,
      actual.raw,
      limits.raw,
      formatBytes,
    );
    checkSeriesBudgets(
      state,
      `html.${routeClass}.gz`,
      actual.gz,
      limits.gz,
      formatBytes,
    );
  }
}

function evaluateColdLoadBudgets(state, coldLoadReport, coldLoadBudgets) {
  if (!coldLoadBudgets) return;
  const defaults = coldLoadBudgets.default ?? {};
  const perRoute = coldLoadBudgets.routes ?? {};
  for (const [route, metrics] of Object.entries(coldLoadReport.routes)) {
    const limits = { ...defaults, ...(perRoute[route] ?? {}) };
    for (const key of COLD_LOAD_BYTE_KEYS) {
      recordCeiling(
        state,
        `coldLoad[${route}].${key}`,
        metrics[key],
        limits[key],
        formatBytes,
      );
    }
    for (const key of COLD_LOAD_COUNT_KEYS) {
      recordCeiling(
        state,
        `coldLoad[${route}].${key}`,
        metrics[key],
        limits[key],
        String,
      );
    }
  }
}

function evaluateBoilerplateBudgets(
  state,
  boilerplateReport,
  boilerplateBudgets,
) {
  if (!boilerplateBudgets) return;
  for (const [metric, limits] of Object.entries(boilerplateBudgets)) {
    checkSeriesBudgets(
      state,
      `boilerplate.${metric}`,
      boilerplateReport[metric],
      limits,
      formatBytes,
    );
  }
}

function evaluateJsonBudgets(state, jsonReport, jsonBudgets) {
  if (!jsonBudgets) return;
  checkSeriesBudgets(
    state,
    "json.allRaw",
    jsonReport.allRaw,
    jsonBudgets.allRaw,
    formatBytes,
  );
  checkSeriesBudgets(
    state,
    "json.allGz",
    jsonReport.allGz,
    jsonBudgets.allGz,
    formatBytes,
  );
  for (const [endpoint, limits] of Object.entries(
    jsonBudgets.endpoints ?? {},
  )) {
    const actual = jsonReport.endpoints[endpoint];
    if (!actual) continue;
    recordCeiling(
      state,
      `json[${endpoint}].raw`,
      actual.raw,
      limits.raw,
      formatBytes,
    );
    recordCeiling(
      state,
      `json[${endpoint}].gz`,
      actual.gz,
      limits.gz,
      formatBytes,
    );
  }
}

/**
 * Evaluate a static payload audit report against configured budget ceilings.
 *
 * @param {ReturnType<typeof auditStaticDist>} report
 * @param {Record<string, any> | null | undefined} staticBudgets
 * @returns {{
 *   passed: boolean;
 *   failures: Array<{ metric: string; actual: number; limit: number; message: string }>;
 *   checkedCount: number;
 * }}
 */
export function evaluateStaticBudgets(report, staticBudgets) {
  const budgets = staticBudgets?.static ?? staticBudgets;
  const state = { failures: [], checkedCount: 0 };
  if (!budgets) {
    return { passed: true, failures: [], checkedCount: 0 };
  }
  evaluateHtmlBudgets(state, report.html, budgets.html);
  evaluateColdLoadBudgets(state, report.coldLoad, budgets.coldLoad);
  evaluateBoilerplateBudgets(state, report.boilerplate, budgets.boilerplate);
  evaluateJsonBudgets(state, report.json, budgets.json);
  return {
    passed: state.failures.length === 0,
    failures: state.failures,
    checkedCount: state.checkedCount,
  };
}

function formatComparisonCell(before, after, formatter) {
  if (typeof before !== "number" || !Number.isFinite(before)) return "n/a";
  return `${formatter(before)} -> ${formatter(after)} (${formatDeltaPct(before, after)})`;
}

function buildHtmlTable(report, baseline) {
  const hasBase = Boolean(baseline?.html?.byClass);
  const header = hasBase
    ? "| Route Class | Count | Raw p50 | Raw p95 | Raw max | Gz p50 | Gz p95 | Gz max | Raw p50 (base -> cur) | Gz p50 (base -> cur) |"
    : "| Route Class | Count | Raw p50 | Raw p95 | Raw max | Gz p50 | Gz p95 | Gz max |";
  const sep = hasBase
    ? "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
    : "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |";
  const rows = [header, sep];

  for (const key of ROUTE_CLASSES) {
    const entry = report.html.byClass[key];
    if (!entry || (key !== "all" && entry.raw.count === 0)) continue;
    const baseCols = [
      `\`${key}\``,
      String(entry.raw.count),
      formatBytes(entry.raw.p50),
      formatBytes(entry.raw.p95),
      formatBytes(entry.raw.max),
      formatBytes(entry.gz.p50),
      formatBytes(entry.gz.p95),
      formatBytes(entry.gz.max),
    ];
    if (hasBase) {
      const prev = baseline.html.byClass[key];
      baseCols.push(
        formatComparisonCell(prev?.raw?.p50, entry.raw.p50, formatBytes),
        formatComparisonCell(prev?.gz?.p50, entry.gz.p50, formatBytes),
      );
    }
    rows.push(`| ${baseCols.join(" | ")} |`);
  }
  return rows.join("\n");
}

function buildColdLoadTable(report, baseline) {
  const hasBase = Boolean(baseline?.coldLoad?.routes);
  const header = hasBase
    ? "| Route | JS Raw | JS Gz | Modules | Depth | CSS Raw | CSS Gz | CSS Files | JS Gz (base -> cur) | CSS Gz (base -> cur) |"
    : "| Route | JS Raw | JS Gz | Modules | Depth | CSS Raw | CSS Gz | CSS Files |";
  const sep = hasBase
    ? "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
    : "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |";
  const rows = [header, sep];

  for (const [route, metrics] of Object.entries(report.coldLoad.routes)) {
    const cols = [
      `\`${route}\``,
      formatBytes(metrics.jsRaw),
      formatBytes(metrics.jsGz),
      String(metrics.jsModules),
      String(metrics.jsDepth),
      formatBytes(metrics.cssRaw),
      formatBytes(metrics.cssGz),
      String(metrics.cssFiles),
    ];
    if (hasBase) {
      const prev = baseline.coldLoad.routes[route];
      cols.push(
        formatComparisonCell(prev?.jsGz, metrics.jsGz, formatBytes),
        formatComparisonCell(prev?.cssGz, metrics.cssGz, formatBytes),
      );
    }
    rows.push(`| ${cols.join(" | ")} |`);
  }
  return rows.join("\n");
}

function buildBoilerplateTable(report, baseline) {
  const hasBase = Boolean(baseline?.boilerplate);
  const header = hasBase
    ? "| Metric | p50 | p95 | max | Total | p50 (base -> cur) |"
    : "| Metric | p50 | p95 | max | Total |";
  const sep = hasBase
    ? "| --- | ---: | ---: | ---: | ---: | ---: |"
    : "| --- | ---: | ---: | ---: | ---: |";
  const rows = [header, sep];

  for (const [metric, series] of Object.entries(report.boilerplate)) {
    const cols = [
      `\`${metric}\``,
      formatBytes(series.p50),
      formatBytes(series.p95),
      formatBytes(series.max),
      formatBytes(series.total),
    ];
    if (hasBase) {
      cols.push(
        formatComparisonCell(
          baseline.boilerplate[metric]?.p50,
          series.p50,
          formatBytes,
        ),
      );
    }
    rows.push(`| ${cols.join(" | ")} |`);
  }
  return rows.join("\n");
}

function buildJsonTable(report, baseline) {
  const hasBase = Boolean(baseline?.json?.endpoints);
  const header = hasBase
    ? "| Endpoint | Raw | Gz | Raw (base -> cur) | Gz (base -> cur) |"
    : "| Endpoint | Raw | Gz |";
  const sep = hasBase
    ? "| --- | ---: | ---: | ---: | ---: |"
    : "| --- | ---: | ---: |";
  const rows = [header, sep];

  for (const [endpoint, sizes] of Object.entries(report.json.endpoints)) {
    const cols = [
      `\`${endpoint}\``,
      formatBytes(sizes.raw),
      formatBytes(sizes.gz),
    ];
    if (hasBase) {
      const prev = baseline.json.endpoints[endpoint];
      cols.push(
        formatComparisonCell(prev?.raw, sizes.raw, formatBytes),
        formatComparisonCell(prev?.gz, sizes.gz, formatBytes),
      );
    }
    rows.push(`| ${cols.join(" | ")} |`);
  }
  return rows.join("\n");
}

/**
 * Format a static payload audit report and evaluation into GitHub-flavored
 * Markdown tables, with optional before->after delta columns against a baseline.
 *
 * @param {ReturnType<typeof auditStaticDist>} report
 * @param {ReturnType<typeof evaluateStaticBudgets>} evaluation
 * @param {ReturnType<typeof auditStaticDist> | null} [baselineReport]
 * @returns {string}
 */
export function formatStaticMarkdown(report, evaluation, baselineReport) {
  const baseline = baselineReport?.report ?? baselineReport;
  const status = evaluation.passed
    ? `PASS (${evaluation.checkedCount} checks)`
    : `FAIL (${evaluation.failures.length} violations / ${evaluation.checkedCount} checks)`;
  const sections = [
    "## Static Payload Distribution & Budget Report",
    "",
    `- **Status:** ${status}`,
    `- **HTML:** ${report.meta.htmlCount} files (${formatBytes(report.html.totalRaw)} raw / ${formatBytes(report.html.totalGz)} gz)`,
    `- **JSON:** ${report.meta.jsonCount} files (${formatBytes(report.json.allRaw.total)} raw / ${formatBytes(report.json.allGz.total)} gz)`,
    `- **Audit Time:** ${formatMs(report.meta.elapsedMs)}`,
  ];

  if (evaluation.failures.length > 0) {
    sections.push(
      "",
      "### Budget Violations",
      "",
      ...evaluation.failures.map((failure) => `- ${failure.message}`),
    );
  }

  sections.push(
    "",
    "### HTML Payload Distribution by Route Class",
    "",
    buildHtmlTable(report, baseline),
    "",
    "### Cold-Load JS & Blocking CSS Graphs",
    "",
    buildColdLoadTable(report, baseline),
    "",
    "### Inline HTML Boilerplate",
    "",
    buildBoilerplateTable(report, baseline),
    "",
    "### Key JSON Endpoints",
    "",
    buildJsonTable(report, baseline),
  );

  return sections.join("\n");
}
