#!/usr/bin/env node
/**
 * Manual on-demand multi-source content pull CLI (#368).
 *
 * Examples:
 *   bun run pull-source -- --source lom --category Veils --limit 25
 *   bun run pull-source -- --source lom --page "Daevic" --dry-run
 *   bun run pull-source -- --source d20pfsrd --url https://www.d20pfsrd.com/alternative-rule-systems/akashic-mysteries/ --discover-prefix https://www.d20pfsrd.com/alternative-rule-systems/akashic-mysteries/ --limit 10
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveArchiveDir } from "./converter/fetch/archiveStore.mjs";
import {
  DEFAULT_D20PFSRD_ALLOW_PREFIX,
  DEFAULT_D20PFSRD_DELAY_MS,
  discoverD20pfsrdLinks,
  fetchD20pfsrdPages,
} from "./converter/fetch/d20pfsrd.mjs";
import {
  DEFAULT_MEDIAWIKI_API_URL,
  DEFAULT_MEDIAWIKI_DELAY_MS,
  fetchCategoryMembers,
  fetchMediaWikiPages,
} from "./converter/fetch/mediawiki.mjs";

const USAGE = `Usage: bun run pull-source -- --source <lom|d20pfsrd> [options]

Options:
  --source <lom|d20pfsrd>   Source adapter to pull (required)
  --category <Name>         MediaWiki category to enumerate (repeatable)
  --page <Title>            MediaWiki page title to fetch (repeatable)
  --url <URL>               d20pfsrd seed/page URL to fetch (repeatable)
  --discover-prefix <URL>   Follow in-scope child links under this prefix
  --namespace <Name>        Snapshot namespace folder (default: pages)
  --archive-dir <Path>      Override archive directory (or SOURCE_ARCHIVE_DIR)
  --limit <N>               Max category members or discovered child URLs
  --delay-ms <N>            Polite delay between requests in ms
  --dry-run                 Print planned pull targets without writing files
  --force                   Refetch even when cached revid/ETag matches
  --help                    Show this help message
`;

const VALUE_FLAGS = new Map([
  ["--source", "source"],
  ["--category", "categories"],
  ["--page", "pages"],
  ["--url", "urls"],
  ["--discover-prefix", "discoverPrefix"],
  ["--namespace", "namespace"],
  ["--archive-dir", "archiveDir"],
  ["--limit", "limit"],
  ["--delay-ms", "delayMs"],
]);

const ARRAY_KEYS = new Set(["categories", "pages", "urls"]);

function parsePositiveInt(raw, flagName, allowZero = false) {
  const num = Number(raw);
  if (!Number.isInteger(num) || (allowZero ? num < 0 : num <= 0)) {
    throw new Error(`Invalid integer for ${flagName}: "${raw}"`);
  }
  return num;
}

function createDefaultArgs() {
  return {
    source: "",
    categories: [],
    pages: [],
    urls: [],
    discoverPrefix: "",
    namespace: "pages",
    archiveDir: "",
    limit: undefined,
    delayMs: undefined,
    dryRun: false,
    force: false,
    help: false,
  };
}

function applyFlagValue(parsed, flag, value) {
  const key = VALUE_FLAGS.get(flag);
  if (ARRAY_KEYS.has(key)) {
    parsed[key].push(value);
  } else if (key === "limit") {
    parsed.limit = parsePositiveInt(value, flag, false);
  } else if (key === "delayMs") {
    parsed.delayMs = parsePositiveInt(value, flag, true);
  } else {
    parsed[key] = value;
  }
}

export function parsePullArgs(argv) {
  const parsed = createDefaultArgs();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") continue;
    if (token === "--help" || token === "-h") {
      parsed.help = true;
      continue;
    }
    if (token === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }
    if (token === "--force") {
      parsed.force = true;
      continue;
    }
    if (VALUE_FLAGS.has(token)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Missing value for ${token}`);
      }
      applyFlagValue(parsed, token, value);
      continue;
    }
    throw new Error(`Unknown flag: ${token}`);
  }
  return parsed;
}

function validateArgs(args) {
  if (args.source !== "lom" && args.source !== "d20pfsrd") {
    throw new Error('Option --source must be "lom" or "d20pfsrd"');
  }
  if (
    args.source === "lom" &&
    args.categories.length === 0 &&
    args.pages.length === 0
  ) {
    throw new Error("Source lom requires at least one --category or --page");
  }
  if (args.source === "d20pfsrd" && args.urls.length === 0) {
    throw new Error("Source d20pfsrd requires at least one --url");
  }
}

function printSummary(summary, archiveDir, log) {
  log(
    `Summary: fetched=${summary.fetched} skipped=${summary.skipped} failed=${summary.failed} archiveDir=${archiveDir}`,
  );
}

async function runLomPull(args, archiveDir, deps) {
  const delayMs = args.delayMs ?? DEFAULT_MEDIAWIKI_DELAY_MS;
  const apiUrl = deps.apiUrl ?? DEFAULT_MEDIAWIKI_API_URL;
  if (args.dryRun) {
    deps.log(
      `Dry run (lom): categories=${args.categories.length} pages=${args.pages.length} archiveDir=${archiveDir}`,
    );
    return { fetched: 0, skipped: 0, failed: 0 };
  }

  const allTitles = [...args.pages];
  for (const category of args.categories) {
    const remaining =
      args.limit !== undefined
        ? Math.max(0, args.limit - (allTitles.length - args.pages.length))
        : undefined;
    if (remaining === 0) break;
    const members = await fetchCategoryMembers({
      apiUrl,
      category,
      limit: remaining,
      delayMs,
      fetchImpl: deps.fetchImpl,
    });
    for (const member of members) allTitles.push(member.title);
  }

  const res = await fetchMediaWikiPages({
    apiUrl,
    titles: allTitles,
    archiveDir,
    source: "lom",
    namespace: args.namespace,
    delayMs,
    force: args.force,
    fetchImpl: deps.fetchImpl,
  });
  return {
    fetched: res.fetched.length,
    skipped: res.skipped.length,
    failed: res.failed.length,
  };
}

function collectDiscoveredUrls(seedSnapshots, seedUrls, prefix, limit) {
  const seen = new Set(seedUrls);
  const discovered = [];
  for (const snap of seedSnapshots) {
    if (snap?.rawFormat !== "html") continue;
    for (const childUrl of discoverD20pfsrdLinks(
      snap.rawContent,
      snap.url,
      prefix,
    )) {
      if (seen.has(childUrl)) continue;
      seen.add(childUrl);
      discovered.push(childUrl);
      if (limit !== undefined && discovered.length >= limit) {
        return discovered;
      }
    }
  }
  return discovered;
}

async function runD20pfsrdPull(args, archiveDir, deps) {
  const delayMs = args.delayMs ?? DEFAULT_D20PFSRD_DELAY_MS;
  const allowPrefix = args.discoverPrefix || DEFAULT_D20PFSRD_ALLOW_PREFIX;
  if (args.dryRun) {
    deps.log(
      `Dry run (d20pfsrd): urls=${args.urls.length} discoverPrefix=${args.discoverPrefix || "none"} archiveDir=${archiveDir}`,
    );
    return { fetched: 0, skipped: 0, failed: 0 };
  }

  const seedRes = await fetchD20pfsrdPages({
    urls: args.urls,
    archiveDir,
    source: "d20pfsrd",
    namespace: args.namespace,
    allowPrefix,
    delayMs,
    force: args.force,
    fetchImpl: deps.fetchImpl,
  });

  let fetched = seedRes.fetched.length;
  let skipped = seedRes.skipped.length;
  let failed = seedRes.failed.length;

  if (args.discoverPrefix) {
    const childUrls = collectDiscoveredUrls(
      seedRes.snapshots,
      args.urls,
      args.discoverPrefix,
      args.limit,
    );
    if (childUrls.length > 0) {
      const childRes = await fetchD20pfsrdPages({
        urls: childUrls,
        archiveDir,
        source: "d20pfsrd",
        namespace: args.namespace,
        allowPrefix: args.discoverPrefix,
        delayMs,
        force: args.force,
        fetchImpl: deps.fetchImpl,
      });
      fetched += childRes.fetched.length;
      skipped += childRes.skipped.length;
      failed += childRes.failed.length;
    }
  }

  return { fetched, skipped, failed };
}

export async function runPullCli(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const errorLog = deps.errorLog ?? console.error;
  let args;
  try {
    args = parsePullArgs(argv);
    if (args.help) {
      log(USAGE.trimEnd());
      return 0;
    }
    validateArgs(args);
  } catch (err) {
    errorLog(err instanceof Error ? err.message : String(err));
    errorLog(USAGE.trimEnd());
    return 1;
  }

  const archiveDir = resolveArchiveDir({
    archiveDir: args.archiveDir || undefined,
    env: deps.env ?? process.env,
  });

  try {
    const runDeps = { ...deps, log };
    const summary =
      args.source === "lom"
        ? await runLomPull(args, archiveDir, runDeps)
        : await runD20pfsrdPull(args, archiveDir, runDeps);
    printSummary(summary, archiveDir, log);
    return summary.failed > 0 ? 1 : 0;
  } catch (err) {
    errorLog(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runPullCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
