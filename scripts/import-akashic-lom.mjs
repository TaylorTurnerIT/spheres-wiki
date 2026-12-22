#!/usr/bin/env node
/**
 * Offline Library of Metzofitz (LoM) -> Akashic Mysteries Partner Wiki importer (#364).
 *
 * Reads cached MediaWiki snapshots offline via `archiveStore.mjs`, validates every
 * entry's sourcebook against verbatim OGL Section 15 notices in
 * `sites/spheres/src/content/__built-in__/articles/legal.md`, deduplicates
 * strictly against existing curated PR 2 content under `sites/akashic/src/content/`,
 * writes verified `_book.yaml` + typed `.md` entries, and emits a quarantine report
 * to `docs/akashic-lom-quarantine.md`.
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { indexExistingContent } from "./converter/core/coverageDiff.mjs";
import {
  listSnapshots,
  resolveArchiveDir,
  slugifySourceTitle,
} from "./converter/fetch/archiveStore.mjs";
import { normalizeMediaWikiSnapshot } from "./converter/sources/mediawiki.mjs";
import { findSourceArtifacts } from "./converter/sources/normalizedDoc.mjs";

const ROOT_DIR = process.cwd();
const LEGAL_PATH = path.join(
  ROOT_DIR,
  "sites/spheres/src/content/__built-in__/articles/legal.md",
);
const OUT_ROOT = path.join(ROOT_DIR, "sites/akashic/src/content");
const QUARANTINE_REPORT_PATH = path.join(
  ROOT_DIR,
  "docs/akashic-lom-quarantine.md",
);

const NAMESPACES = [
  "constellations",
  "veils",
  "archetypes",
  "feats",
  "classes",
];

const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SPHERES_CANONICAL_BOOK_RE =
  /^(?:spheres of akasha|akashic spheres\b|sphereshaping\b)/i;

const CANONICAL_SLOTS = new Set([
  "headband",
  "head",
  "neck",
  "shoulders",
  "chest",
  "body",
  "wrists",
  "hands",
  "ring",
  "belt",
  "feet",
  "blood",
  "voice",
  "storm",
  "interface",
  "minor",
]);

const SLOT_ALIASES = new Map([
  ["wrist", "wrists"],
  ["shoulder", "shoulders"],
  ["hand", "hands"],
  ["foot", "feet"],
  ["boots", "feet"],
  ["belts", "belt"],
  ["rings", "ring"],
  ["chests", "chest"],
  ["necks", "neck"],
  ["bodies", "body"],
  ["headbands", "headband"],
  ["heads", "head"],
  ["bloods", "blood"],
]);

const TYPE_DIRS = {
  constellations: "constellations",
  veils: "veils",
  archetypes: "archetypes",
  feats: "feats",
  classes: "classes",
};

const BAB_MAP = new Map([
  ["1", "full"],
  ["full", "full"],
  ["3/4", "3/4"],
  ["1/2", "half"],
  ["half", "half"],
]);

function normalizeTitleKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeBaseEntryName(value) {
  return normalizeTitleKey(
    String(value ?? "").replace(
      /\s*\((?:archetype|feat|[\w\s]+ archetype)\)\s*$/i,
      "",
    ),
  );
}

function extractPublisherFromNotice(notice, fallback) {
  const afterYear = notice.match(/(?:©|Copyright)\s*\d{4}[,.;:\s]*(.+)$/i);
  if (!afterYear) return fallback || "Unknown Publisher";
  const cleaned = afterYear[1]
    .split(/;|\bAuthors?\s*:|\.\s+Authors?\b/i)[0]
    .replace(/[.,;:\s]+$/, "")
    .trim();
  return cleaned || fallback || "Unknown Publisher";
}

function parseNoticeLine(line) {
  if (!line || line.startsWith("#") || line.startsWith("<")) return null;
  if (!/(?:©|Copyright\s+\d{4})/i.test(line)) return null;
  const splitIdx = line.search(/(?:,?\s*\.?\s*)(?:©|Copyright\s+\d{4})/i);
  if (splitIdx <= 0) return null;
  const title = line
    .slice(0, splitIdx)
    .replace(/[.,;:\s]+$/, "")
    .trim();
  const normTitle = normalizeTitleKey(title);
  if (!normTitle) return null;
  const yearMatch = line.match(/(?:©|Copyright)\s*(\d{4})/i);
  const year = yearMatch ? yearMatch[1] : null;
  return {
    title,
    normTitle,
    publishedDate: year ? `${year}-01-01` : "1970-01-01",
    publisher: extractPublisherFromNotice(line, ""),
    oglNotice: line,
  };
}

/** Build normalized title -> verified verbatim OGL Section 15 notice lookup. */
function buildVerifiedOglLookup(legalPath) {
  const legal = fs.readFileSync(legalPath, "utf8");
  const start = legal.indexOf("## Section 15: Copyright Notices");
  if (start === -1) {
    throw new Error("Could not find Section 15 heading in legal.md");
  }
  const end = legal.indexOf("### Art", start);
  const sec15 = legal.slice(start, end === -1 ? undefined : end);
  const lookup = new Map();
  for (const rawLine of sec15.split(/\r?\n/)) {
    const parsed = parseNoticeLine(rawLine.trim());
    if (parsed && !lookup.has(parsed.normTitle)) {
      lookup.set(parsed.normTitle, parsed);
    }
  }
  return lookup;
}

function indexExistingBookSlugs(existingIndex) {
  const byNormTitle = new Map();
  for (const [slug, meta] of existingIndex.books.entries()) {
    const norm = normalizeTitleKey(meta.title);
    if (norm) byNormTitle.set(norm, { slug, meta });
  }
  return byNormTitle;
}

function indexExistingTypeKeys(existingIndex) {
  const byTypeId = new Set();
  const byTypeName = new Set();
  const allIds = new Set();
  for (const entry of existingIndex.entries) {
    const typeDir = entry.relPath.split("/")[2] ?? "";
    byTypeId.add(`${typeDir}:${entry.id}`);
    allIds.add(entry.id);
    const normName = normalizeBaseEntryName(entry.name);
    if (normName) byTypeName.add(`${typeDir}:${normName}`);
  }
  return { byTypeId, byTypeName, allIds };
}

function getInfoboxIndexedValues(fields, prefix) {
  const re = new RegExp(`^${prefix}\\d*$`, "i");
  return Object.entries(fields)
    .filter(([key, val]) => re.test(key) && String(val).trim())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([, val]) => String(val).trim());
}

function stripMarkdownPlain(text) {
  return String(text ?? "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSummary(markdown) {
  for (const block of String(markdown ?? "").split(/\n{2,}/)) {
    const trimmed = block.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("|")) {
      continue;
    }
    if (/^\*\*(?:Prerequisites?|Role|Parent Class):/i.test(trimmed)) continue;
    const plain = stripMarkdownPlain(trimmed);
    if (plain.length < 15) continue;
    return plain.length > 180 ? `${plain.slice(0, 177).trimEnd()}...` : plain;
  }
  return undefined;
}

function extractPrerequisites(markdown) {
  const match = String(markdown ?? "").match(
    /^\*\*Prerequisites?:\*\*\s*(.+)$/im,
  );
  if (!match) return undefined;
  return stripMarkdownPlain(match[1]).replace(/\.$/, "").trim() || undefined;
}

function normalizeSlotId(raw) {
  const clean = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (CANONICAL_SLOTS.has(clean)) return clean;
  return SLOT_ALIASES.get(clean) ?? null;
}

function inferVeilSlots(fields, categories) {
  const slots = [];
  for (const raw of getInfoboxIndexedValues(fields, "slot")) {
    for (const part of raw.split(/[,/]/)) {
      const id = normalizeSlotId(part);
      if (id && !slots.includes(id)) slots.push(id);
    }
  }
  if (slots.length > 0) return slots;
  const catLower = categories.map((c) => c.toLowerCase());
  for (const special of ["minor", "storm", "voice", "interface"]) {
    if (catLower.some((c) => c.includes(`${special} veils`))) {
      return [special];
    }
  }
  return [];
}

function inferVeilKind(categories) {
  const checks = [
    ["title", (c) => c === "title veils"],
    ["lunar", (c) => c === "lunar veils"],
    [
      "trinity",
      (c) =>
        c === "trinity veils" ||
        c === "city of seven seraphs: akashic trinity veils",
    ],
    ["brand", (c) => c === "brand veils"],
    ["storm", (c) => c === "storm veils"],
    ["dao", (c) => c === "dao veils"],
    ["minor", (c) => c === "minor veils"],
    ["enhanced", (c) => c === "enhanced veils" || c.startsWith("enhanced (")],
  ];
  const lower = categories.map((c) => c.toLowerCase());
  for (const [kind, pred] of checks) {
    if (lower.some(pred)) return kind;
  }
  return "standard";
}

function extractVeilSet(categories) {
  for (const cat of categories) {
    const match = cat.match(/^(.+?)\s+set veils$/i);
    if (match?.[1]) return match[1].trim();
  }
  return undefined;
}

function uniqueKebabTags(items) {
  const out = [];
  for (const item of items) {
    const slug = slugifySourceTitle(item);
    if (slug && slug !== "untitled" && !out.includes(slug)) {
      out.push(slug);
    }
  }
  return out;
}

function buildConstellationEntry(id, doc, fields) {
  const formsRaw = fields.manifestation ?? "";
  const forms = [
    ...new Set(
      formsRaw
        .split(/[,/]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  const elementTag =
    fields.element && fields.element.trim().length <= 20
      ? [fields.element]
      : [];
  const tags = uniqueKebabTags([
    "constellation",
    ...elementTag,
    ...(fields.cosmology ? [fields.cosmology] : []),
  ]);
  return {
    relPath: `astral/constellations/${id}.md`,
    frontmatter: {
      id,
      name: doc.title,
      ...(fields.cosmology ? { cosmology: fields.cosmology } : {}),
      forms,
      ...(fields.alignment ? { alignment: fields.alignment } : {}),
      tags,
      ...(extractSummary(doc.markdown)
        ? { summary: extractSummary(doc.markdown) }
        : {}),
    },
    body: doc.markdown,
  };
}

function buildVeilEntry(id, doc, fields) {
  const slots = inferVeilSlots(fields, doc.categories);
  if (slots.length === 0) {
    return {
      skipReason: "No canonical chakra slot mapping (special/see text)",
    };
  }
  const classes = getInfoboxIndexedValues(fields, "class");
  const descriptors = getInfoboxIndexedValues(fields, "descriptor");
  const veilKind = inferVeilKind(doc.categories);
  const veilSet = extractVeilSet(doc.categories);
  const savingThrow = fields.savingthrow?.trim() || undefined;
  const tags = [...new Set([veilKind, ...slots])];
  const summary = extractSummary(doc.markdown);

  return {
    relPath: `veils/veils/${veilKind}/${id}.md`,
    frontmatter: {
      id,
      name: doc.title,
      slots,
      classes,
      descriptors,
      veilKind,
      ...(veilSet ? { veilSet } : {}),
      ...(savingThrow ? { savingThrow } : {}),
      tags,
      ...(summary ? { summary } : {}),
    },
    body: doc.markdown,
  };
}

function buildArchetypeEntry(id, doc, fields) {
  const className = fields.class1?.trim();
  if (!className) {
    return { skipReason: "Missing class1 field in archetype infobox" };
  }
  const tags = uniqueKebabTags(["archetype", className]);
  const summary = extractSummary(doc.markdown);
  return {
    relPath: `classes/archetypes/${id}.md`,
    frontmatter: {
      id,
      name: doc.title,
      className: className.toLowerCase(),
      tags,
      ...(summary ? { summary } : {}),
    },
    body: doc.markdown,
  };
}

function buildFeatEntry(id, doc, fields) {
  const subcats = getInfoboxIndexedValues(fields, "subcategory");
  const tags = uniqueKebabTags(["feat", ...subcats]);
  const requires = extractPrerequisites(doc.markdown);
  const summary = extractSummary(doc.markdown);
  return {
    relPath: `essence/feats/${id}.md`,
    frontmatter: {
      id,
      name: doc.title,
      ...(requires ? { requires } : {}),
      tags,
      ...(summary ? { summary } : {}),
    },
    body: doc.markdown,
  };
}

function parseSaveProgression(raw) {
  const val = String(raw ?? "").trim();
  if (val === "2") return "good";
  if (val === "1") return "poor";
  return undefined;
}

function buildClassEntry(id, doc, fields) {
  const hitDieMatch = String(fields.hitdie ?? "").match(/d?(\d+)/i);
  const hitDie = hitDieMatch ? Number.parseInt(hitDieMatch[1], 10) : undefined;
  const skillRanks = /^\d+$/.test(String(fields.skilleachlevel ?? "").trim())
    ? Number.parseInt(fields.skilleachlevel.trim(), 10)
    : undefined;
  const babProgression = BAB_MAP.get(String(fields.bab ?? "").toLowerCase());
  const fort = parseSaveProgression(fields.savefort);
  const ref = parseSaveProgression(fields.saveref);
  const will = parseSaveProgression(fields.savewill);
  const summary = extractSummary(doc.markdown);

  return {
    relPath: `classes/classes/${id}.md`,
    frontmatter: {
      id,
      name: doc.title,
      isPrestige: doc.categories.some((c) => /prestige/i.test(c)),
      ...(hitDie ? { hitDie } : {}),
      ...(skillRanks !== undefined ? { skillRanks } : {}),
      ...(fields.alignment ? { alignment: fields.alignment } : {}),
      ...(babProgression ? { babProgression } : {}),
      ...(fort ? { fortSaveProgression: fort } : {}),
      ...(ref ? { refSaveProgression: ref } : {}),
      ...(will ? { willSaveProgression: will } : {}),
      tags: ["class", "veilweaver"],
      ...(summary ? { summary } : {}),
    },
    body: doc.markdown,
  };
}

const ENTRY_BUILDERS = {
  constellations: buildConstellationEntry,
  veils: buildVeilEntry,
  archetypes: buildArchetypeEntry,
  feats: buildFeatEntry,
  classes: buildClassEntry,
};

function resolveSourceBookLabel(doc) {
  const fields = doc.infobox?.fields ?? {};
  return (
    fields.sourcebook?.trim() ||
    fields.sourcebook1?.trim() ||
    doc.detectedSourceBooks[0]?.trim() ||
    ""
  );
}

function validateCandidate(id, doc, oglLookup) {
  if (!id || !KEBAB_RE.test(id)) {
    return { ok: false, reason: `Invalid kebab-case id: "${id}"`, book: "" };
  }
  const bookLabel = resolveSourceBookLabel(doc);
  if (!bookLabel) {
    return {
      ok: false,
      reason: "Missing sourcebook metadata (no OGL notice match)",
      book: "(none)",
    };
  }
  if (SPHERES_CANONICAL_BOOK_RE.test(normalizeTitleKey(bookLabel))) {
    return {
      ok: false,
      reason: "Canonical on spheres.wiki (Spheres-Akashic crossover)",
      book: bookLabel,
    };
  }
  const ogl = oglLookup.get(normalizeTitleKey(bookLabel));
  if (!ogl) {
    return {
      ok: false,
      reason: "Missing verbatim Section 15 OGL notice in legal.md",
      book: bookLabel,
    };
  }
  if (doc.warnings.length > 0) {
    return {
      ok: false,
      reason: `Adapter warning: ${doc.warnings[0]}`,
      book: bookLabel,
    };
  }
  const artifacts = findSourceArtifacts(doc.markdown);
  if (artifacts.length > 0) {
    return {
      ok: false,
      reason: `SOURCE_ARTIFACT_RULES violation: ${artifacts.join(", ")}`,
      book: bookLabel,
    };
  }
  if (!doc.markdown.trim()) {
    return { ok: false, reason: "Empty markdown body", book: bookLabel };
  }
  return { ok: true, ogl, bookLabel };
}

function writeBookYamlIfNew(bookSlug, ogl, fallbackPub, existingBooks) {
  if (existingBooks.has(bookSlug)) return;
  const bookDir = path.join(OUT_ROOT, bookSlug);
  const yamlPath = path.join(bookDir, "_book.yaml");
  if (fs.existsSync(yamlPath)) return;
  fs.mkdirSync(bookDir, { recursive: true });
  const meta = {
    title: ogl.title,
    publisher: ogl.publisher || fallbackPub || "Unknown Publisher",
    publishedDate: ogl.publishedDate,
    oglNotice: ogl.oglNotice,
  };
  fs.writeFileSync(yamlPath, stringifyYaml(meta), "utf8");
}

function writeEntryFile(bookSlug, entry) {
  const fullPath = path.join(OUT_ROOT, bookSlug, entry.relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  const content = `---\n${stringifyYaml(entry.frontmatter)}---\n\n${entry.body.trim()}\n`;
  fs.writeFileSync(fullPath, content, "utf8");
}

function recordQuarantine(state, ns, slug, title, book, reason) {
  state.quarantined.push({ ns, slug, title, book, reason });
  const groupKey = `${book}|||${reasonCategory(reason)}`;
  const prev = state.quarantineGroups.get(groupKey) ?? {
    book,
    category: reasonCategory(reason),
    count: 0,
    namespaces: {},
  };
  prev.count += 1;
  prev.namespaces[ns] = (prev.namespaces[ns] ?? 0) + 1;
  state.quarantineGroups.set(groupKey, prev);
}

function reasonCategory(reason) {
  if (reason.includes("Canonical on spheres.wiki")) {
    return "Canonical on spheres.wiki (Spheres-Akashic crossover)";
  }
  if (reason.includes("Section 15") || reason.includes("Missing sourcebook")) {
    return "Missing verbatim Section 15 OGL notice";
  }
  if (reason.includes("Class Table")) {
    return "Unparsed {{Class Table}} template warning";
  }
  if (reason.includes("Adapter warning")) {
    return "Unparsed template or table warning";
  }
  if (reason.includes("SOURCE_ARTIFACT_RULES")) {
    return "Source artifact violation";
  }
  if (reason.includes("No canonical chakra slot")) {
    return "Non-standard chakra slot (special/see text)";
  }
  return reason;
}

function processSnapshot(ns, snap, ctx, state) {
  state.scanned += 1;
  state.scannedByNs[ns] = (state.scannedByNs[ns] ?? 0) + 1;
  const doc = normalizeMediaWikiSnapshot(snap);
  const id = slugifySourceTitle(snap.slug || doc.id);
  const typeDir = TYPE_DIRS[ns];
  const normName = normalizeBaseEntryName(doc.title);

  if (
    ctx.existingKeys.byTypeId.has(`${typeDir}:${id}`) ||
    ctx.existingKeys.byTypeName.has(`${typeDir}:${normName}`)
  ) {
    state.skippedExisting += 1;
    state.skippedByNs[ns] = (state.skippedByNs[ns] ?? 0) + 1;
    return;
  }

  const check = validateCandidate(id, doc, ctx.oglLookup);
  if (!check.ok) {
    recordQuarantine(state, ns, id, doc.title, check.book, check.reason);
    return;
  }

  if (ctx.importedTypeIds.has(`${typeDir}:${id}`)) {
    recordQuarantine(
      state,
      ns,
      id,
      doc.title,
      check.bookLabel,
      `Duplicate ${typeDir} id within import batch`,
    );
    return;
  }

  const fields = doc.infobox?.fields ?? {};
  const built = ENTRY_BUILDERS[ns](id, doc, fields);
  if (built.skipReason) {
    recordQuarantine(
      state,
      ns,
      id,
      doc.title,
      check.bookLabel,
      built.skipReason,
    );
    return;
  }

  const existingBook = ctx.existingBookByTitle.get(check.ogl.normTitle);
  const bookSlug = existingBook?.slug ?? slugifySourceTitle(check.ogl.title);

  writeBookYamlIfNew(
    bookSlug,
    check.ogl,
    fields.sourcepub,
    ctx.existingIndex.books,
  );
  writeEntryFile(bookSlug, built);

  ctx.importedTypeIds.add(`${typeDir}:${id}`);
  ctx.existingKeys.byTypeId.add(`${typeDir}:${id}`);
  state.imported += 1;
  state.importedByNs[ns] = (state.importedByNs[ns] ?? 0) + 1;
  state.importedByBook.set(
    bookSlug,
    (state.importedByBook.get(bookSlug) ?? 0) + 1,
  );
  if (ns === "veils") {
    for (const s of built.frontmatter.slots) {
      state.slotsImported.add(s);
    }
  }
}

function renderQuarantineMarkdown(state, existingCount) {
  const nsRows = NAMESPACES.map((ns) => {
    const scanned = state.scannedByNs[ns] ?? 0;
    const imported = state.importedByNs[ns] ?? 0;
    const skipped = state.skippedByNs[ns] ?? 0;
    const quarantined = scanned - imported - skipped;
    return `| ${ns} | ${scanned} | ${imported} | ${skipped} | ${quarantined} |`;
  });

  const bookRows = [...state.importedByBook.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([slug, count]) => `| \`${slug}\` | ${count} |`);

  const qRows = [...state.quarantineGroups.values()]
    .sort((a, b) => b.count - a.count || a.book.localeCompare(b.book))
    .map((g) => {
      const nsSummary = Object.entries(g.namespaces)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      const safeBook = g.book.replace(/\|/g, "\\|");
      const safeCat = g.category.replace(/\|/g, "\\|");
      return `| ${safeBook} | ${g.count} | ${nsSummary} | ${safeCat} |`;
    });

  return [
    "# Akashic Mysteries LoM Import & Quarantine Report",
    "",
    "Generated offline by `scripts/import-akashic-lom.mjs` from cached Library of Metzofitz MediaWiki snapshots.",
    "Only entries matching a **verified verbatim OGL Section 15 notice** in `sites/spheres/src/content/__built-in__/articles/legal.md`, with `warnings.length === 0` and zero `SOURCE_ARTIFACT_RULES` violations, were imported.",
    "",
    "## Summary",
    "",
    "| Metric | Count |",
    "| --- | --- |",
    `| Existing curated PR 2 entries (preserved untouched) | ${existingCount} |`,
    `| Total LoM snapshots scanned | ${state.scanned} |`,
    `| Newly imported verified entries | ${state.imported} |`,
    `| Skipped (already present from PR 2) | ${state.skippedExisting} |`,
    `| Quarantined | ${state.quarantined.length} |`,
    "",
    "## Breakdown by Type",
    "",
    "| Namespace | Scanned | Imported | Skipped (PR 2) | Quarantined |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...nsRows,
    "",
    "## Newly Imported Entries by Book",
    "",
    "| Book Slug | Imported Count |",
    "| --- | ---: |",
    ...bookRows,
    "",
    "## Quarantined Books & Entries",
    "",
    "| Source Book | Count | Namespaces | Quarantine Reason |",
    "| --- | ---: | --- | --- |",
    ...qRows,
    "",
  ].join("\n");
}

function validateWrittenContent() {
  const seen = new Set();
  let count = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".md")) {
        const rel = path.relative(OUT_ROOT, full);
        const raw = fs.readFileSync(full, "utf8");
        const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
        if (!m) throw new Error(`Missing frontmatter in ${rel}`);
        const fm = parseYaml(m[1]);
        const key = `${rel.split(path.sep)[2]}:${fm.id}`;
        if (seen.has(key)) throw new Error(`Duplicate entry key: ${key}`);
        seen.add(key);
        count += 1;
      }
    }
  };
  walk(OUT_ROOT);
  return count;
}

function main() {
  const archiveDir = resolveArchiveDir({ env: process.env });
  const oglLookup = buildVerifiedOglLookup(LEGAL_PATH);
  const existingIndex = indexExistingContent(OUT_ROOT);
  const ctx = {
    oglLookup,
    existingIndex,
    existingBookByTitle: indexExistingBookSlugs(existingIndex),
    existingKeys: indexExistingTypeKeys(existingIndex),
    importedTypeIds: new Set(),
  };

  const state = {
    scanned: 0,
    imported: 0,
    skippedExisting: 0,
    scannedByNs: {},
    importedByNs: {},
    skippedByNs: {},
    importedByBook: new Map(),
    quarantined: [],
    quarantineGroups: new Map(),
    slotsImported: new Set(),
  };

  for (const ns of NAMESPACES) {
    const snapshots = listSnapshots({
      archiveDir,
      source: "lom",
      namespace: ns,
    });
    for (const snap of snapshots) {
      processSnapshot(ns, snap, ctx, state);
    }
  }

  fs.mkdirSync(path.dirname(QUARANTINE_REPORT_PATH), { recursive: true });
  fs.writeFileSync(
    QUARANTINE_REPORT_PATH,
    renderQuarantineMarkdown(state, existingIndex.entries.length),
    "utf8",
  );

  const totalOnDisk = validateWrittenContent();
  console.log(
    JSON.stringify(
      {
        archiveDir,
        verifiedOglBooksInLegalMd: oglLookup.size,
        scanned: state.scanned,
        imported: state.imported,
        skippedExisting: state.skippedExisting,
        quarantined: state.quarantined.length,
        importedByNs: state.importedByNs,
        booksTouched: state.importedByBook.size,
        totalEntriesOnDisk: totalOnDisk,
        slotsImported: [...state.slotsImported].sort(),
      },
      null,
      2,
    ),
  );
}

main();
