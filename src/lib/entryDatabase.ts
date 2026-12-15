import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { SYSTEMS } from "../config/site";
import { getCanonicalArticleHref } from "./articleRoutes";
import {
  boonDetailPath,
  drawbackDetailPath,
  traditionDetailPath,
} from "./castingTraditions/routes";
import {
  acfClassName,
  archetypeFeatureDetailPath,
  classFeatureDetailPath,
} from "./classAttachments";
import {
  assignSystemUniqueIds,
  canonicalSphereId,
  contentEntryKey,
  type IdentityRecord,
} from "./entryIdentity";
import { normalizeEntryData } from "./entryNormalization";
import { getPathDerivedFeatUrl } from "./featCategories";
import { STAGED_SYSTEMS } from "./inferFromPath";
import { getMagicItemUrl } from "./magicItemCategories";
import type { PowerEdition } from "./types";

// Prefer the source tree so bundled Astro prerender chunks can resolve content.
const _moduleDir = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_CONTENT_DIR = path.resolve(process.cwd(), "src/content");
const DEFAULT_CONTENT_DIR = fs.existsSync(SOURCE_CONTENT_DIR)
  ? SOURCE_CONTENT_DIR
  : path.resolve(_moduleDir, "../content");
const FRONTMATTER_CHUNK_SIZE = 4096;
const MAX_FRONTMATTER_BYTES = 256 * 1024;
const ROUTABLE_CLASS_SYSTEMS = new Set(Object.keys(SYSTEMS));
const ENTRY_FRONTMATTER_KEYS = new Set([
  "id",
  "name",
  "sphere",
  "dualSphere",
  "system",
  "type",
  "edition",
  "modifies",
  "category",
  "className",
  "archetypeId",
  "isAlternateClassFeature",
]);

interface EditionBucket {
  original?: any;
  polished?: any;
  shared?: any;
  ultimate?: any;
  first?: any;
}

let dbCache: Map<string, EditionBucket> | null = null;
let unscopedIdIndex: Map<string, EditionBucket> | null = null;
let nameIndex: Map<string, EditionBucket> | null = null;
let sphereCanonicalIndex: Map<string, string> | null = null;
const fileEditionCache = new Map<string, PowerEdition | undefined>();
const bookYamlCache = new Map<
  string,
  {
    system?: string;
    title?: string;
    publishedDate?: string;
    edition?: PowerEdition;
    staged?: boolean;
  }
>();

interface EntryCache {
  entries: Map<string, EditionBucket>;
  unscopedIds: Map<string, EditionBucket>;
  names: Map<string, EditionBucket>;
  sphereCanonical: Map<string, string>;
}

function getFilesRecursively(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getFilesRecursively(filePath));
    } else if (entry.name.endsWith(".md")) {
      results.push(filePath);
    }
  }
  return results;
}

function readFrontmatterYaml(filePath: string): string | null {
  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.allocUnsafe(FRONTMATTER_CHUNK_SIZE);
    const decoder = new StringDecoder("utf8");
    let content = "";
    let offset = 0;

    while (offset < MAX_FRONTMATTER_BYTES) {
      const bytesRead = fs.readSync(
        fd,
        buffer,
        0,
        FRONTMATTER_CHUNK_SIZE,
        offset,
      );
      if (bytesRead === 0) return null;

      offset += bytesRead;
      content += decoder.write(buffer.subarray(0, bytesRead));
      if (!content.startsWith("---")) return null;

      const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
      if (match) return match[1];
    }
  } finally {
    fs.closeSync(fd);
  }

  return null;
}

function readFrontmatter(filePath: string): any {
  const yaml = readFrontmatterYaml(filePath);
  if (!yaml) return {};

  const scalarFrontmatter = parseEntryScalarFrontmatter(yaml);
  if (scalarFrontmatter) return scalarFrontmatter;

  try {
    return parseYaml(yaml) || {};
  } catch {
    return {};
  }
}

function parseEntryScalarFrontmatter(
  yaml: string,
): Record<string, string> | null {
  const frontmatter: Record<string, string> = {};

  for (const line of yaml.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9_-]*):(?:\s*(.*))?$/);
    if (!match) continue;

    const [, key, rawValue = ""] = match;
    if (!ENTRY_FRONTMATTER_KEYS.has(key)) continue;
    // Let boolean frontmatter keys use the full YAML parser so types stay accurate.
    if (key === "isAlternateClassFeature") return null;

    const value = parseSimpleScalar(rawValue);
    if (value === null) return null;
    frontmatter[key] = value;
  }

  // Every entry participating in name lookups should have a top-level name.
  // If this fast path cannot see one, fall back to the full YAML parser.
  return frontmatter.name ? frontmatter : null;
}

function parseSimpleScalar(rawValue: string): string | null {
  const value = rawValue.trim();
  if (isUnsupportedScalar(value)) return null;

  if (value.startsWith('"')) return parseDoubleQuotedScalar(value);
  if (value.startsWith("'")) return parseSingleQuotedScalar(value);

  return parseUnquotedScalar(value);
}

function isUnsupportedScalar(value: string): boolean {
  return value === "" || value === "|" || value === ">";
}

function parseDoubleQuotedScalar(value: string): string | null {
  if (!value.endsWith('"')) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseSingleQuotedScalar(value: string): string | null {
  if (!value.endsWith("'")) return null;
  return value.slice(1, -1).replace(/''/g, "'");
}

function parseUnquotedScalar(value: string): string {
  const commentIndex = value.search(/\s#/);
  return (commentIndex === -1 ? value : value.slice(0, commentIndex)).trim();
}

function readBookMeta(contentDir: string, bookSlug: string) {
  if (!bookYamlCache.has(bookSlug)) {
    try {
      const bookYamlPath = path.join(contentDir, bookSlug, "_book.yaml");
      bookYamlCache.set(
        bookSlug,
        fs.existsSync(bookYamlPath)
          ? parseYaml(fs.readFileSync(bookYamlPath, "utf8"))
          : {},
      );
    } catch {
      bookYamlCache.set(bookSlug, {});
    }
  }

  return bookYamlCache.get(bookSlug)?.system;
}

function getBookMeta(contentDir: string, bookSlug: string) {
  readBookMeta(contentDir, bookSlug);
  return bookYamlCache.get(bookSlug) ?? {};
}

function createCache(contentDir: string): EntryCache {
  const cache: EntryCache = {
    entries: new Map(),
    unscopedIds: new Map(),
    names: new Map(),
    sphereCanonical: new Map(),
  };

  if (!fs.existsSync(contentDir)) return cache;

  const records: IdentityRecord[] = [];
  for (const [sourceIndex, filePath] of getFilesRecursively(
    contentDir,
  ).entries()) {
    const scanned = readEntry(contentDir, filePath);
    if (!scanned) continue;
    records.push({ ...scanned, sourceIndex });
  }

  const assigned = assignSystemUniqueIds(records);
  const archetypeClassMap = new Map<string, string>();
  for (const record of assigned) {
    const entry = record.entry as Record<string, unknown>;
    if (
      !entry.modifies &&
      entry.type === "archetype" &&
      typeof entry.system === "string" &&
      typeof entry.id === "string" &&
      typeof entry.className === "string"
    ) {
      archetypeClassMap.set(`${entry.system}:${entry.id}`, entry.className);
    }
  }

  for (const record of assigned) {
    if (!record.entry.modifies) {
      const entry = enrichArchetypeFeatureClass(
        record.entry,
        archetypeClassMap,
      );
      addEntryToCache(cache, entry, record.edition, record.originalId);
    }
  }

  return cache;
}

function enrichArchetypeFeatureClass(
  entry: any,
  archetypeClassMap: ReadonlyMap<string, string>,
): any {
  if (entry.type !== "archetype-feature" || !entry.archetypeId) return entry;
  const resolvedClassName = entry.isAlternateClassFeature
    ? acfClassName(entry.archetypeId)
    : archetypeClassMap.get(`${entry.system}:${entry.archetypeId}`);
  return resolvedClassName ? { ...entry, resolvedClassName } : entry;
}

function resolveEntryEdition(
  normalized: Record<string, unknown>,
  bookMeta: { edition?: PowerEdition },
): PowerEdition | undefined {
  if (normalized.system !== "power") return undefined;
  const raw = normalized.edition;
  if (raw === "polished" || raw === "ultimate" || raw === "original") {
    return raw;
  }
  return bookMeta.edition;
}

function readEntry(
  contentDir: string,
  filePath: string,
): (IdentityRecord & { entry: any }) | null {
  const relPath = path.relative(contentDir, filePath);
  const parts = relPath.split(path.sep);
  const bookSlug = parts[0];
  const entryPath = parts.slice(1).join("/");
  const frontmatter = readFrontmatter(filePath);
  const bookMeta = getBookMeta(contentDir, bookSlug);
  if (bookMeta.staged === true) return null;
  const normalized = normalizeEntryData(
    frontmatter,
    entryPath,
    bookMeta.system,
  );
  if (
    typeof normalized.system === "string" &&
    STAGED_SYSTEMS.has(normalized.system)
  ) {
    return null;
  }
  const entryType =
    typeof normalized.type === "string" ? normalized.type : null;
  const entryId = typeof normalized.id === "string" ? normalized.id : null;
  if (!entryType || !entryId) return null;

  return {
    sourceBook: bookSlug,
    sourceBookTitle: bookMeta.title,
    publishedDate: bookMeta.publishedDate ?? "1970-01-01",
    sourceIndex: 0,
    edition: resolveEntryEdition(normalized, bookMeta),
    entry: {
      ...normalized,
      type: entryType,
      id: entryId,
    },
  };
}

export function addToEditionBucket(
  map: Map<string, EditionBucket>,
  key: string,
  entry: any,
  edition: PowerEdition | undefined,
): void {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = {};
    map.set(key, bucket);
  }
  bucket.first ??= entry;
  // Slots are named after the editions; edition-neutral entries share one.
  const slot: keyof EditionBucket = edition ?? "shared";
  bucket[slot] ??= entry;
}

const EDITION_FALLBACK_ORDER: Record<
  PowerEdition,
  ReadonlyArray<keyof EditionBucket>
> = {
  polished: ["polished", "ultimate", "shared", "original", "first"],
  ultimate: ["ultimate", "shared", "polished", "original", "first"],
  original: ["original", "shared", "ultimate", "polished", "first"],
};

/** Editionless callers default to shared, then Polished, then Ultimate. */
const EDITIONLESS_FALLBACK_ORDER: ReadonlyArray<keyof EditionBucket> = [
  "shared",
  "polished",
  "ultimate",
  "original",
  "first",
];

export function pickFromBucket(
  bucket: EditionBucket | undefined,
  edition?: PowerEdition,
): any {
  if (!bucket) return undefined;
  const order = edition
    ? EDITION_FALLBACK_ORDER[edition]
    : EDITIONLESS_FALLBACK_ORDER;
  for (const slot of order) {
    if (bucket[slot]) return bucket[slot];
  }
  return undefined;
}

function effectiveEditionForSystem(
  system: string | undefined,
  edition?: PowerEdition,
): PowerEdition | undefined {
  return !system || system === "power" ? edition : undefined;
}

function collectSphereNameKeys(entry: any, scope: string, name: string) {
  const spheres = new Set<string>(
    [
      entry.sphere,
      entry.canonicalSphere,
      entry.dualSphere,
      entry.canonicalDualSphere,
    ].filter(Boolean),
  );
  return [...spheres].map((sphere) => `${scope}:${sphere}:${name}`);
}

function indexEntryIds(
  cache: EntryCache,
  entry: any,
  edition: PowerEdition | undefined,
  originalId?: string,
): void {
  const ids =
    originalId && originalId !== entry.id ? [entry.id, originalId] : [entry.id];
  for (const id of ids) {
    addToEditionBucket(
      cache.entries,
      contentEntryKey(entry.type, entry.system, id),
      entry,
      edition,
    );
    addToEditionBucket(
      cache.unscopedIds,
      `${entry.type}:${id}`,
      entry,
      edition,
    );
  }
}

function indexEntryNames(
  cache: EntryCache,
  entry: any,
  edition: PowerEdition | undefined,
): void {
  if (!entry.name) return;
  if (entry.type === "class" && !ROUTABLE_CLASS_SYSTEMS.has(entry.system)) {
    return;
  }
  const name = entry.name.toLowerCase();
  const scope = `${entry.type}:${entry.system ?? "_"}`;
  const nameKeys = [
    `${scope}:${name}`,
    `${entry.type}:${name}`,
    ...collectSphereNameKeys(entry, scope, name),
  ];
  for (const key of nameKeys) {
    addToEditionBucket(cache.names, key, entry, edition);
  }
}

function addEntryToCache(
  cache: EntryCache,
  entry: any,
  edition: PowerEdition | undefined,
  originalId?: string,
): void {
  indexEntryIds(cache, entry, edition, originalId);
  if (entry.type === "sphere" && entry.canonicalId) {
    cache.sphereCanonical.set(
      `${entry.system ?? "_"}:${entry.id}`,
      entry.canonicalId,
    );
  }
  indexEntryNames(cache, entry, edition);
}

function ensureCache() {
  if (dbCache) return;
  const cache = createCache(DEFAULT_CONTENT_DIR);
  dbCache = cache.entries;
  unscopedIdIndex = cache.unscopedIds;
  nameIndex = cache.names;
  sphereCanonicalIndex = cache.sphereCanonical;
}

export function resolveEditionForFile(
  filePath?: string,
): PowerEdition | undefined {
  if (!filePath) return undefined;
  const resolved = path.resolve(filePath);
  if (fileEditionCache.has(resolved)) return fileEditionCache.get(resolved);

  const relPath = path.relative(DEFAULT_CONTENT_DIR, resolved);
  if (!relPath || relPath.startsWith("..") || path.isAbsolute(relPath)) {
    fileEditionCache.set(resolved, undefined);
    return undefined;
  }

  const parts = relPath.split(path.sep);
  const bookSlug = parts[0];
  const entryPath = parts.slice(1).join("/");
  if (!bookSlug || !entryPath) {
    fileEditionCache.set(resolved, undefined);
    return undefined;
  }

  const bookMeta = getBookMeta(DEFAULT_CONTENT_DIR, bookSlug);
  const frontmatter = fs.existsSync(resolved) ? readFrontmatter(resolved) : {};
  const normalized = normalizeEntryData(
    frontmatter,
    entryPath,
    bookMeta.system,
  );
  const edition = resolveEntryEdition(normalized, bookMeta);
  fileEditionCache.set(resolved, edition);
  return edition;
}

export function getEntryUrl(
  type: string,
  id: string,
  base: string = "/",
  system?: string,
  edition?: PowerEdition,
): string | null {
  ensureCache();
  const effectiveEdition = effectiveEditionForSystem(system, edition);
  const bucket = system
    ? dbCache?.get(contentEntryKey(type, system, id))
    : unscopedIdIndex?.get(`${type}:${id}`);
  const entry = pickFromBucket(bucket, effectiveEdition);
  if (!entry) return null;
  return buildEntryUrl(entry, base);
}

function lookupSphereQualifiedName(
  type: string,
  lowerName: string,
  system: string | undefined,
  sphere: string,
  effectiveEdition: PowerEdition | undefined,
): any {
  const scope = `${type}:${system ?? "_"}`;
  const direct = pickFromBucket(
    nameIndex?.get(`${scope}:${sphere}:${lowerName}`),
    effectiveEdition,
  );
  if (direct) return direct;

  const canonical =
    sphereCanonicalIndex?.get(`${system ?? "_"}:${sphere}`) ??
    canonicalSphereId(sphere);
  if (canonical !== sphere) {
    const viaCanonical = pickFromBucket(
      nameIndex?.get(`${scope}:${canonical}:${lowerName}`),
      effectiveEdition,
    );
    if (viaCanonical) return viaCanonical;
  }

  return pickFromBucket(
    nameIndex?.get(`${scope}:any:${lowerName}`),
    effectiveEdition,
  );
}

export function getEntryUrlByName(
  type: string,
  name: string,
  base: string = "/",
  system?: string,
  sphere?: string,
  edition?: PowerEdition,
): string | null {
  ensureCache();
  const effectiveEdition = effectiveEditionForSystem(system, edition);
  const lowerName = name.toLowerCase();
  // An explicit sphere is authoritative: a missing local match must not fall
  // back to an unrelated same-name talent elsewhere in the system.
  if (sphere) {
    const entry = lookupSphereQualifiedName(
      type,
      lowerName,
      system,
      sphere,
      effectiveEdition,
    );
    return entry ? buildEntryUrl(entry, base) : null;
  }
  const scopedKey = `${type}:${system ?? ""}${system ? ":" : ""}${lowerName}`;
  const entry =
    pickFromBucket(nameIndex?.get(scopedKey), effectiveEdition) ??
    pickFromBucket(nameIndex?.get(`${type}:${lowerName}`), effectiveEdition);
  if (!entry) return null;
  return buildEntryUrl(entry, base);
}

function buildEntryUrl(entry: any, base: string): string | null {
  const basePath = base.endsWith("/") ? base.slice(0, -1) : base;
  const builder = ENTRY_URL_BUILDERS[entry.type];
  return builder ? builder(entry, basePath) : null;
}

const ENTRY_URL_BUILDERS: Record<
  string,
  (entry: any, base: string) => string | null
> = {
  talent: buildTalentUrl,
  feat: buildFeatUrl,
  sphere: buildSphereUrl,
  class: buildClassUrl,
  "class-feature": buildClassFeatureUrl,
  article: buildArticleUrl,
  archetype: buildArchetypeUrl,
  "archetype-feature": buildArchetypeFeatureUrl,
  "class-trait": buildClassTraitUrl,
  tag: buildTagUrl,
  "magic-item": buildMagicItemUrl,
  drawback: buildDrawbackUrl,
  boon: buildBoonUrl,
  tradition: buildTraditionUrl,
};

function hasFields(entry: any, fields: string[]): boolean {
  return fields.every((field) => Boolean(entry[field]));
}

function buildTalentUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "sphere", "id"])) return null;
  return `${basePath}/${entry.system}/${entry.sphere}/${entry.id}/`;
}

function buildFeatUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"])) return null;
  return `${basePath}${getPathDerivedFeatUrl(entry)}`;
}

function buildMagicItemUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"])) return null;
  return `${basePath}${getMagicItemUrl(entry)}`;
}

function buildSphereUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"])) return null;
  return `${basePath}/${entry.system}/${entry.id}/`;
}

function buildClassUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"])) return null;
  if (!ROUTABLE_CLASS_SYSTEMS.has(entry.system)) return null;
  return `${basePath}/${entry.system}/classes/${entry.id}/`;
}

function buildClassFeatureUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "className", "id"])) return null;
  if (!ROUTABLE_CLASS_SYSTEMS.has(entry.system)) return null;
  return `${basePath}${classFeatureDetailPath(entry)}`;
}

function buildArticleUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["id"])) return null;
  const canonical = getCanonicalArticleHref(entry.system, entry.id);
  if (canonical) return `${basePath}${canonical}`;
  return entry.system
    ? `${basePath}/${entry.system}/articles/${entry.id}/`
    : `${basePath}/articles/${entry.id}/`;
}

function buildArchetypeUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "className", "id"])) return null;
  return `${basePath}/${entry.system}/classes/${entry.className}/${entry.id}/`;
}

function buildArchetypeFeatureUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "archetypeId", "id", "resolvedClassName"])) {
    return null;
  }
  if (!ROUTABLE_CLASS_SYSTEMS.has(entry.system)) return null;
  return `${basePath}${archetypeFeatureDetailPath(entry, entry.resolvedClassName)}`;
}

function buildClassTraitUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "className", "id"])) return null;
  return `${basePath}/${entry.system}/classes/${entry.className}/traits/${entry.id}/`;
}

function buildTagUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["id"])) return null;
  return `${basePath}/tags/${entry.id}/`;
}

function buildDrawbackUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"]) || entry.system !== "power") {
    return null;
  }
  return `${basePath}${drawbackDetailPath(entry)}`;
}

function buildBoonUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"]) || entry.system !== "power") {
    return null;
  }
  return `${basePath}${boonDetailPath(entry)}`;
}

function buildTraditionUrl(entry: any, basePath: string): string | null {
  if (!hasFields(entry, ["system", "id"]) || entry.system !== "power") {
    return null;
  }
  return `${basePath}${traditionDetailPath(entry)}`;
}
