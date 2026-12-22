/**
 * Deterministic decomposition script converting all 45 archived Markdown files in
 * `sites/spheres/src/content/akashic-mysteries-archive/akashic/articles/` into
 * individually typed, validated Markdown files under `sites/akashic/src/content/<book-slug>/`.
 *
 * Strictly read-only on `sites/spheres/`. Replaces the placeholder
 * `sites/akashic/src/content/akashic-mysteries-core/` directory when run.
 */

import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

const ROOT_DIR = process.cwd();
const ARCHIVE_DIR = path.join(
  ROOT_DIR,
  "sites/spheres/src/content/akashic-mysteries-archive/akashic/articles",
);
const OUT_ROOT = path.join(ROOT_DIR, "sites/akashic/src/content");

const BOOKS = {
  "akashic-mysteries": {
    title: "Akashic Mysteries",
    publisher: "Dreamscarred Press",
    publishedDate: "2014-01-01",
    oglNotice:
      "Akashic Mysteries, © 2014 Dreamscarred Press; Author: Michael Sayre",
  },
  "city-of-seven-seraphs-akashic-trinity": {
    title: "City of Seven Seraphs: Akashic Trinity",
    publisher: "Lost Spheres Publishing",
    publishedDate: "2018-01-01",
    oglNotice:
      "City of Seven Seraphs: Akashic Trinity, © 2018, Lost Spheres Publishing; Author: Michael Sayre.",
  },
  "divergent-paths-rajah": {
    title: "Divergent Paths: Rajah",
    publisher: "Dreamscarred Press",
    publishedDate: "2017-01-01",
    oglNotice:
      "Divergent Paths: Rajah, © 2017, Dreamscarred Press. Authors: Jade Ripley and Ehn Jolly.",
  },
  "classes-of-the-lost-spheres-zodiac": {
    title: "Classes of the Lost Spheres: Zodiac",
    publisher: "Lost Spheres Publishing",
    publishedDate: "2018-01-01",
    oglNotice:
      "Classes of the Lost Spheres: Zodiac, © 2018, Lost Spheres Publishing; Author: Michael Sayre. Christen N. Sowards",
  },
  "akashic-kingdoms": {
    title: "Akashic Kingdoms (Studio M—)",
    publisher: "Studio M—",
    publishedDate: "1970-01-01",
    oglNotice:
      "Studio M— Akashic Kingdoms / Investitures (Section 15 notice verification pending — see legal.md).",
  },
};

const KNOWN_SLOTS = new Set([
  "hands",
  "feet",
  "head",
  "wrists",
  "shoulders",
  "headband",
  "neck",
  "belt",
  "chest",
  "body",
  "ring",
  "blood",
  "storm",
  "voice",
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

const CLASS_FILES = [
  { id: "vizier", book: "akashic-mysteries", isPrestige: false },
  { id: "daevic", book: "akashic-mysteries", isPrestige: false },
  { id: "guru", book: "akashic-mysteries", isPrestige: false },
  { id: "black-templar", book: "akashic-mysteries", isPrestige: true },
  { id: "amplifier", book: "akashic-mysteries", isPrestige: true },
  {
    id: "nexus",
    book: "city-of-seven-seraphs-akashic-trinity",
    isPrestige: false,
  },
  {
    id: "eclipse",
    book: "city-of-seven-seraphs-akashic-trinity",
    isPrestige: false,
  },
  {
    id: "radiant",
    book: "city-of-seven-seraphs-akashic-trinity",
    isPrestige: false,
  },
  { id: "rajah", book: "divergent-paths-rajah", isPrestige: false },
  {
    id: "zodiac",
    book: "classes-of-the-lost-spheres-zodiac",
    isPrestige: false,
  },
];

const ARCHETYPE_FILES = [
  "adaptive-gunner",
  "akashic-warrior",
  "celestial-knight",
  "hashasheen",
  "mysterial",
  "prism-mage",
  "rageshaper",
  "raveler",
  "resonant-song",
  "snake-charmer",
  "swarm-master",
  "veiled-lord",
  "yaksa-caller",
];

const ARTICLE_FILES = [
  { id: "veilweaving-rules", book: "akashic-mysteries", system: "veils" },
  { id: "akashic-mysteries", book: "akashic-mysteries", system: "veils" },
  {
    id: "akashic-reference-materials",
    book: "akashic-mysteries",
    system: "veils",
  },
  {
    id: "akashic-favored-class-bonuses",
    book: "akashic-mysteries",
    system: "classes",
  },
  {
    id: "akashic-animal-companions",
    book: "akashic-mysteries",
    system: "classes",
  },
  { id: "aegis-customizations", book: "akashic-mysteries", system: "classes" },
  { id: "akashic-rogue-talents", book: "akashic-mysteries", system: "classes" },
  { id: "albedo", book: "akashic-mysteries", system: "classes" },
  { id: "buraq", book: "akashic-mysteries", system: "classes" },
  { id: "gamla", book: "akashic-mysteries", system: "classes" },
  { id: "sobek", book: "akashic-mysteries", system: "classes" },
  { id: "suqur", book: "akashic-mysteries", system: "classes" },
  { id: "akashic-traits", book: "akashic-mysteries", system: "essence" },
  { id: "akashic-weapons", book: "akashic-mysteries", system: "essence" },
  {
    id: "akashic-wondrous-items",
    book: "akashic-mysteries",
    system: "essence",
  },
];

const toSlug = (raw) =>
  raw
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const stripTrailingDivider = (text) =>
  text
    .trim()
    .replace(/(?:\r?\n\s*---+\s*)+$/g, "")
    .trim();

function splitFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw.trim() };
  return { data: parseYaml(match[1]) ?? {}, body: match[2].trim() };
}

function readArchive(name) {
  const filePath = path.join(ARCHIVE_DIR, `${name}.md`);
  return splitFrontmatter(fs.readFileSync(filePath, "utf8"));
}

function formatEntry(frontmatter, body) {
  const yamlText = stringifyYaml(frontmatter, {
    lineWidth: 0,
    defaultStringType: "PLAIN",
    defaultKeyType: "PLAIN",
  }).trim();
  return `---\n${yamlText}\n---\n\n${stripTrailingDivider(body)}\n`;
}

function writeFile(relPath, content) {
  const fullPath = path.join(OUT_ROOT, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, "utf8");
}

function splitListField(value) {
  if (!value) return [];
  const cleaned = value
    .replace(/<sup>.*?<\/sup>/gi, "")
    .replace(/\(.*?\)/g, (m) => m.replace(/,/g, " /"))
    .replace(/\.$/, "")
    .trim();
  if (!cleaned || /^none$/i.test(cleaned)) return [];
  return cleaned
    .split(/,|;|\bor\b/i)
    .map((part) => part.replace(/\*/g, "").trim())
    .filter((part) => part && !/^none$/i.test(part));
}

function normalizeSlots(raw) {
  const out = [];
  for (const token of splitListField(raw)) {
    const key = toSlug(token);
    const canonical = SLOT_ALIASES.get(key) ?? key;
    if (KNOWN_SLOTS.has(canonical) && !out.includes(canonical)) {
      out.push(canonical);
    }
  }
  return out;
}

function normalizeClasses(raw) {
  const out = [];
  for (const token of splitListField(raw)) {
    const clean = token
      .replace(/\s*\(.*?\)\s*/g, "")
      .replace(/\s+veil\s+list$/i, "")
      .replace(/['’]s$/i, "")
      .trim();
    if (!clean) continue;
    const label = clean.charAt(0).toUpperCase() + clean.slice(1);
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

function extractField(block, label) {
  const re = new RegExp(`^\\*\\*${label}:?\\*\\*:?\\s*(.+)$`, "im");
  const match = block.match(re);
  return match ? match[1].trim() : "";
}

function stripVeilMetadata(block) {
  const lines = block.split(/\r?\n/);
  const out = [];
  let skippingHeaderMeta = true;
  for (const line of lines) {
    const isMeta =
      /^\*\*(Descriptors|Class|Classes|Slot|Slots|Saving Throw):?\*\*/i.test(
        line.trim(),
      );
    if (skippingHeaderMeta && (isMeta || !line.trim())) {
      continue;
    }
    skippingHeaderMeta = false;
    out.push(line);
  }
  return stripTrailingDivider(out.join("\n"));
}

function summarizeText(body, fallback) {
  const plain = body
    .split(/\r?\n\r?\n/)
    .map((p) => p.trim())
    .find(
      (p) =>
        p &&
        !p.startsWith("#") &&
        !p.startsWith("|") &&
        !p.startsWith("**") &&
        !p.startsWith("-") &&
        !p.startsWith("<sup>"),
    );
  const src = (plain ?? fallback)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (src.length <= 160) return src;
  const cut = src.slice(0, 157);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:]+$/, "")}…`;
}

function parseSectionsByHeading(text, headingRe) {
  const lines = text.split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    const match = line.match(headingRe);
    if (match) {
      if (current) sections.push(current);
      current = { heading: match[1].trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);
  return sections;
}

function parseVeilRecord({ name, rawBlock, veilKind, book, veilSet }) {
  const id = toSlug(name);
  const descriptors = splitListField(extractField(rawBlock, "Descriptors"));
  const classes = normalizeClasses(
    extractField(rawBlock, "Class") || extractField(rawBlock, "Classes"),
  );
  const slots = normalizeSlots(
    extractField(rawBlock, "Slot") || extractField(rawBlock, "Slots"),
  );
  const savingThrow = extractField(rawBlock, "Saving Throw") || undefined;
  const body = stripVeilMetadata(rawBlock);
  return {
    id,
    name: name.trim(),
    book,
    veilKind,
    veilSet,
    slots,
    classes,
    descriptors,
    savingThrow,
    summary: summarizeText(body, `${name.trim()} veil.`),
    body,
  };
}

function mergeClassTag(record, className) {
  if (!record.classes.includes(className)) {
    record.classes.push(className);
    record.classes.sort((a, b) => a.localeCompare(b));
  }
}

function extractStandardVeils(veilsMap) {
  const { body } = readArchive("veil-list-and-descriptions");
  const descIdx = body.indexOf("## Veil Descriptions");
  const descBody = body.slice(descIdx + "## Veil Descriptions".length);
  const faqIdx = descBody.indexOf("### FAQ:");
  const veilSection = faqIdx >= 0 ? descBody.slice(0, faqIdx) : descBody;
  const faqSection = faqIdx >= 0 ? descBody.slice(faqIdx) : "";

  for (const sec of parseSectionsByHeading(veilSection, /^#### (.+)$/)) {
    const rec = parseVeilRecord({
      name: sec.heading,
      rawBlock: sec.lines.join("\n"),
      veilKind: "standard",
      book: "akashic-mysteries",
    });
    if (veilsMap.has(rec.id)) {
      throw new Error(`Duplicate standard veil ID: ${rec.id}`);
    }
    veilsMap.set(rec.id, rec);
  }

  if (faqSection.trim()) {
    writeFile(
      "akashic-mysteries/veils/articles/veil-bab-faq.md",
      formatEntry(
        {
          id: "veil-bab-faq",
          name: "FAQ: Veilweaver Level in Place of BAB",
          tags: ["faq", "veils"],
          summary:
            "FAQ note explaining how weapon-like veils replace base attack bonus with veilweaver level.",
        },
        faqSection,
      ),
    );
  }
}

function extractTrinityVeils(veilsMap) {
  const { body } = readArchive("akashic-trinity-veils");
  const setSections = parseSectionsByHeading(body, /^### (.+)$/);
  let setCount = 0;
  for (const setSec of setSections) {
    setCount += 1;
    const setName = setSec.heading.trim();
    const veilSections = parseSectionsByHeading(
      setSec.lines.join("\n"),
      /^#### (.+)$/,
    );
    for (const vSec of veilSections) {
      if (/^Lucent\s*\(/i.test(vSec.heading)) {
        writeFile(
          "city-of-seven-seraphs-akashic-trinity/veils/articles/lucent-companion.md",
          formatEntry(
            {
              id: "lucent-companion",
              name: vSec.heading.trim(),
              tags: ["companion", "veils", "trinity"],
              summary:
                "Outsider servant statblock summoned by the Avatar of Light veil from Akashic Trinity.",
            },
            vSec.lines.join("\n"),
          ),
        );
        continue;
      }
      const rec = parseVeilRecord({
        name: vSec.heading,
        rawBlock: vSec.lines.join("\n"),
        veilKind: "trinity",
        book: "city-of-seven-seraphs-akashic-trinity",
        veilSet: setName,
      });
      if (veilsMap.has(rec.id)) {
        throw new Error(`Duplicate trinity veil ID: ${rec.id}`);
      }
      veilsMap.set(rec.id, rec);
    }
  }
  return setCount;
}

function extractTitleVeils(veilsMap) {
  const { body } = readArchive("title-veils");
  const demiurgeIdx = body.indexOf("##### The Demiurge");
  const titleRulesIdx = body.indexOf("## Title Veils");
  const tableIdx = body.indexOf("##### Table: Title Veils");
  const firstTitleIdx = body.indexOf("#### The Benevolent");

  if (demiurgeIdx >= 0 && titleRulesIdx > demiurgeIdx) {
    const demiBlock = body
      .slice(demiurgeIdx + "##### The Demiurge".length, titleRulesIdx)
      .trim();
    const demi = parseVeilRecord({
      name: "The Demiurge",
      rawBlock: demiBlock,
      veilKind: "title",
      book: "divergent-paths-rajah",
    });
    if (!demi.classes.includes("Rajah")) demi.classes.push("Rajah");
    veilsMap.set(demi.id, demi);
  }

  if (titleRulesIdx >= 0 && tableIdx > titleRulesIdx) {
    const rulesProse = body.slice(titleRulesIdx, tableIdx).trim();
    writeFile(
      "divergent-paths-rajah/astral/articles/title-veils-rules.md",
      formatEntry(
        {
          id: "title-veils-rules",
          name: "Title Veils Rules",
          tags: ["rules", "title-veils"],
          summary:
            "How Rajah Title veils work: entitling allies, range suppression, slots, shared veils, and preparation.",
        },
        rulesProse,
      ),
    );
  }

  const listBody = body.slice(firstTitleIdx);
  for (const sec of parseSectionsByHeading(listBody, /^#### (.+)$/)) {
    const rec = parseVeilRecord({
      name: sec.heading,
      rawBlock: sec.lines.join("\n"),
      veilKind: "title",
      book: "divergent-paths-rajah",
    });
    if (!rec.classes.includes("Rajah")) rec.classes.push("Rajah");
    if (veilsMap.has(rec.id)) {
      throw new Error(`Duplicate title veil ID: ${rec.id}`);
    }
    veilsMap.set(rec.id, rec);
  }
}

function mergeLunarListRefs(listText, veilsMap) {
  for (const line of listText.split(/\r?\n/)) {
    const match = line.match(/^\*\*[A-Za-z]+:\*\*\s*(.+)$/);
    if (!match) continue;
    const names = match[1]
      .replace(/<sup>.*?<\/sup>/gi, "")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    for (const rawName of names) {
      const existing = veilsMap.get(toSlug(rawName));
      if (existing) mergeClassTag(existing, "Lunar");
    }
  }
}

function extractLunarVeils(veilsMap) {
  const { body } = readArchive("lunar-veils");
  const veilsStart = body.indexOf("## Veils");
  const listText = body.slice(0, veilsStart).trim();
  mergeLunarListRefs(listText, veilsMap);

  let mergedCount = 0;
  let newCount = 0;
  for (const setSec of parseSectionsByHeading(
    body.slice(veilsStart),
    /^### (.+)$/,
  )) {
    const setName = setSec.heading.trim();
    for (const vSec of parseSectionsByHeading(
      setSec.lines.join("\n"),
      /^##### (.+)$/,
    )) {
      const rec = parseVeilRecord({
        name: vSec.heading,
        rawBlock: vSec.lines.join("\n"),
        veilKind: "lunar",
        book: "classes-of-the-lost-spheres-zodiac",
        veilSet: setName,
      });
      const existing = veilsMap.get(rec.id);
      if (existing) {
        mergeClassTag(existing, "Lunar");
        if (!existing.veilSet) existing.veilSet = setName;
        mergedCount += 1;
      } else {
        if (!rec.classes.includes("Lunar")) rec.classes.push("Lunar");
        veilsMap.set(rec.id, rec);
        newCount += 1;
      }
    }
  }

  writeFile(
    "classes-of-the-lost-spheres-zodiac/veils/articles/lunar-veil-list.md",
    formatEntry(
      {
        id: "lunar-veil-list",
        name: "Lunar Veil List Overview",
        tags: ["veils", "lunar", "zodiac"],
        summary:
          "Master slot-by-slot Lunar veil list including cross-book City of Seven Seraphs references.",
      },
      listText,
    ),
  );

  return { newCount, mergedCount };
}

function writeVeils(veilsMap) {
  for (const rec of veilsMap.values()) {
    const frontmatter = {
      id: rec.id,
      name: rec.name,
      slots: rec.slots,
      classes: rec.classes,
      descriptors: rec.descriptors,
      veilKind: rec.veilKind,
      ...(rec.veilSet ? { veilSet: rec.veilSet } : {}),
      ...(rec.savingThrow ? { savingThrow: rec.savingThrow } : {}),
      tags: [rec.veilKind, ...rec.slots],
      summary: rec.summary,
    };
    writeFile(
      `${rec.book}/veils/veils/${rec.veilKind}/${rec.id}.md`,
      formatEntry(frontmatter, rec.body),
    );
  }
}

function parseClassMeta(body, isPrestige) {
  const hd = body.match(/\*\*Hit Die:\*\*\s*d(\d+)/i);
  const sr = body.match(/\*\*Skill Ranks per Level:\*\*\s*(\d+)/i);
  const align = body.match(/\*\*Alignment:\*\*\s*([^\n]+)/i);
  const wealth = body.match(/\*\*Starting Wealth:\*\*\s*([^\n]+)/i);
  const tableMatch = body.match(
    /\| (?:Class )?Level \|[^\n]+\n\|[-| :]+\n((?:\|[^\n]+\n?)+)/,
  );
  const rows = tableMatch ? tableMatch[1].trim().split(/\r?\n/) : [];
  const meta = { isPrestige };
  if (hd) meta.hitDie = Number(hd[1]);
  if (sr) meta.skillRanks = Number(sr[1]);
  if (align) meta.alignment = align[1].trim();
  if (wealth) meta.startingWealth = wealth[1].trim();
  if (rows.length > 0) meta.maxLevel = rows.length;
  return meta;
}

function extractClasses() {
  for (const entry of CLASS_FILES) {
    const { data, body } = readArchive(entry.id);
    const meta = parseClassMeta(body, entry.isPrestige);
    const frontmatter = {
      id: entry.id,
      name: String(data.name ?? entry.id),
      ...meta,
      tags: entry.isPrestige ? ["class", "prestige"] : ["class", "veilweaver"],
      summary: String(data.summary ?? summarizeText(body, entry.id)),
    };
    writeFile(
      `${entry.book}/classes/classes/${entry.id}.md`,
      formatEntry(frontmatter, body),
    );
  }
  return CLASS_FILES.length;
}

function parseArchetypeClass(name) {
  const match = name.match(/\(([^)]+?)\s+Archetype\)/i);
  return match ? toSlug(match[1]) : "pf1e";
}

function extractArchetypes() {
  for (const id of ARCHETYPE_FILES) {
    const { data, body } = readArchive(id);
    const name = String(data.name ?? id);
    const className = parseArchetypeClass(name);
    const frontmatter = {
      id,
      name,
      className,
      tags: ["archetype", className],
      summary: String(data.summary ?? summarizeText(body, name)),
    };
    writeFile(
      `akashic-mysteries/classes/archetypes/${id}.md`,
      formatEntry(frontmatter, body),
    );
  }
  return ARCHETYPE_FILES.length;
}

function parseFeatHeading(raw) {
  const tags = [];
  const parens = raw.match(/\(([^)]+)\)/);
  if (parens) {
    for (const part of parens[1].split(",")) {
      const slug = toSlug(part);
      if (slug) tags.push(slug);
    }
  }
  const cleanName = raw
    .replace(/\s*\([^)]+\)\s*/g, " ")
    .replace(/\s*\[[^\]]+\]\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { name: cleanName, id: toSlug(cleanName), tags };
}

function extractFeats() {
  const { body } = readArchive("akashic-feats");
  const firstIdx = body.search(/^##### /m);
  const intro = firstIdx > 0 ? body.slice(0, firstIdx).trim() : "";
  const featBody = firstIdx >= 0 ? body.slice(firstIdx) : body;

  if (intro) {
    writeFile(
      "akashic-mysteries/essence/articles/akashic-feats-rules.md",
      formatEntry(
        {
          id: "akashic-feats-rules",
          name: "Akashic Feats Overview",
          tags: ["feats", "rules"],
          summary:
            "Overview of Akashic feats, essence investment into feats, and confluence prerequisites.",
        },
        intro,
      ),
    );
  }

  let count = 0;
  for (const sec of parseSectionsByHeading(featBody, /^##### (.+)$/)) {
    const parsed = parseFeatHeading(sec.heading);
    const block = stripTrailingDivider(sec.lines.join("\n"));
    const frontmatter = {
      id: parsed.id,
      name: parsed.name,
      category: parsed.tags.includes("akashic")
        ? "akashic"
        : (parsed.tags[0] ?? "general"),
      tags: ["feat", ...parsed.tags],
      summary: summarizeText(block, `${parsed.name} feat.`),
    };
    writeFile(
      `akashic-mysteries/essence/feats/${parsed.id}.md`,
      formatEntry(frontmatter, block),
    );
    count += 1;
  }
  return count;
}

function parseManeuverKind(discLine) {
  const lower = discLine.toLowerCase();
  if (lower.includes("strike")) return "strike";
  if (lower.includes("boost")) return "boost";
  if (lower.includes("counter")) return "counter";
  if (lower.includes("stance")) return "stance";
  return "maneuver";
}

function extractRadiantDawn() {
  const { body } = readArchive("radiant-dawn-martial-discipline");
  const splitIdx = body.indexOf("## Radiant Dawn Maneuvers\n");
  const overview = body.slice(0, splitIdx).trim();
  const maneuversText = body.slice(splitIdx);

  writeFile(
    "divergent-paths-rajah/essence/articles/radiant-dawn-discipline.md",
    formatEntry(
      {
        id: "radiant-dawn-discipline",
        name: "Radiant Dawn Martial Discipline",
        tags: ["radiant-dawn", "discipline", "rules"],
        summary:
          "Radiant Dawn discipline rules, essence mechanics, Sun's Gleam, and the Bank of the Sun martial tradition.",
      },
      overview,
    ),
  );

  let count = 0;
  for (const lvlSec of parseSectionsByHeading(
    maneuversText,
    /^### ([1-9](?:st|nd|rd|th) Level)$/,
  )) {
    const level = Number(lvlSec.heading[0]);
    for (const mSec of parseSectionsByHeading(
      lvlSec.lines.join("\n"),
      /^##### (.+)$/,
    )) {
      const id = toSlug(mSec.heading);
      const raw = stripTrailingDivider(mSec.lines.join("\n"));
      const discLine = extractField(raw, "Discipline");
      const frontmatter = {
        id,
        name: mSec.heading.trim(),
        discipline: "radiant-dawn",
        level,
        maneuverKind: parseManeuverKind(discLine),
        ...(extractField(raw, "Initiation Action")
          ? { initiationAction: extractField(raw, "Initiation Action") }
          : {}),
        ...(extractField(raw, "Range")
          ? { range: extractField(raw, "Range") }
          : {}),
        ...(extractField(raw, "Target")
          ? { target: extractField(raw, "Target") }
          : {}),
        ...(extractField(raw, "Duration")
          ? { duration: extractField(raw, "Duration") }
          : {}),
        tags: ["maneuver", "radiant-dawn", parseManeuverKind(discLine)],
        summary: summarizeText(raw, `${mSec.heading.trim()} maneuver.`),
      };
      writeFile(
        `divergent-paths-rajah/essence/maneuvers/radiant-dawn/${id}.md`,
        formatEntry(frontmatter, raw),
      );
      count += 1;
    }
  }
  return count;
}

function extractInvestitures() {
  const { body: rawBody } = readArchive("investitures");
  const body = rawBody.replace(
    /\[Dominion Attunement\]\(@feat:dominion-attunement\)/g,
    "*Dominion Attunement*",
  );
  const firstIdx = body.search(/^## /m);
  const intro = firstIdx > 0 ? body.slice(0, firstIdx).trim() : "";
  if (intro) {
    writeFile(
      "akashic-kingdoms/astral/articles/investitures-rules.md",
      formatEntry(
        {
          id: "investitures-rules",
          name: "Investitures Rules",
          tags: ["investitures", "kingdom", "rules"],
          summary:
            "How veilbinding kingdom leaders grant settlement Investitures during the Edict phase.",
        },
        intro,
      ),
    );
  }

  let count = 0;
  for (const sec of parseSectionsByHeading(body, /^## (.+)$/)) {
    const id = toSlug(sec.heading);
    const block = stripTrailingDivider(sec.lines.join("\n"));
    const frontmatter = {
      id,
      name: sec.heading.trim(),
      requires:
        "Dominion Attunement feat and ability to bind at least one veil",
      tags: ["investiture", "kingdom"],
      summary: summarizeText(block, `${sec.heading.trim()} investiture.`),
    };
    writeFile(
      `akashic-kingdoms/astral/investitures/${id}.md`,
      formatEntry(frontmatter, block),
    );
    count += 1;
  }
  return count;
}

function extractMagicItemsFromFile(fileId, headingRe, category) {
  const { body } = readArchive(fileId);
  let count = 0;
  for (const sec of parseSectionsByHeading(body, headingRe)) {
    const id = toSlug(sec.heading);
    const block = stripTrailingDivider(sec.lines.join("\n"));
    const priceMatch = block.match(/\*\*Price\*\*\s*([^\n]+)/i);
    const slotMatch = block.match(
      /\*\*Slot\*\*\s*([^*]+?)(?:\s+\*\*CL\*\*|$)/i,
    );
    const auraMatch = block.match(/\*\*Aura\*\*\s*([^\n]+)/i);
    const clMatch = block.match(
      /\*\*CL\*\*\s*([^*]+?)(?:\s+\*\*Weight\*\*|$)/i,
    );
    const frontmatter = {
      id,
      name: sec.heading.trim(),
      category,
      ...(priceMatch ? { price: priceMatch[1].trim() } : {}),
      ...(slotMatch ? { slot: slotMatch[1].trim() } : {}),
      ...(clMatch ? { casterLevel: clMatch[1].trim() } : {}),
      ...(auraMatch ? { aura: auraMatch[1].trim() } : {}),
      tags: ["magic-item", category],
      summary: summarizeText(block, `${sec.heading.trim()} magic item.`),
    };
    writeFile(
      `akashic-mysteries/essence/magic-items/${category}/${id}.md`,
      formatEntry(frontmatter, block),
    );
    count += 1;
  }
  return count;
}

function extractArticles() {
  for (const art of ARTICLE_FILES) {
    const { data, body } = readArchive(art.id);
    const name = String(data.name ?? art.id);
    const frontmatter = {
      id: art.id,
      name,
      tags: Array.isArray(data.tags) ? data.tags : [],
      summary: String(data.summary ?? summarizeText(body, name)),
    };
    writeFile(
      `${art.book}/${art.system}/articles/${art.id}.md`,
      formatEntry(frontmatter, body),
    );
  }
  return ARTICLE_FILES.length;
}

function writeBookYamls() {
  for (const [slug, meta] of Object.entries(BOOKS)) {
    writeFile(
      `${slug}/_book.yaml`,
      `${stringifyYaml(meta, { lineWidth: 0 }).trim()}\n`,
    );
  }
}

function resetOutputDir() {
  for (const slug of [...Object.keys(BOOKS), "akashic-mysteries-core"]) {
    const target = path.join(OUT_ROOT, slug);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }
}

function main() {
  resetOutputDir();
  writeBookYamls();

  const veilsMap = new Map();
  extractStandardVeils(veilsMap);
  const trinitySets = extractTrinityVeils(veilsMap);
  extractTitleVeils(veilsMap);
  const lunarStats = extractLunarVeils(veilsMap);
  writeVeils(veilsMap);

  const classCount = extractClasses();
  const archetypeCount = extractArchetypes();
  const featCount = extractFeats();
  const maneuverCount = extractRadiantDawn();
  const investitureCount = extractInvestitures();
  const weaponCount = extractMagicItemsFromFile(
    "akashic-weapons",
    /^#### (.+)$/,
    "weapons",
  );
  const wondrousCount = extractMagicItemsFromFile(
    "akashic-wondrous-items",
    /^## (.+)$/,
    "wondrous-item",
  );
  const articleCount = extractArticles();

  const byKind = {};
  for (const v of veilsMap.values()) {
    byKind[v.veilKind] = (byKind[v.veilKind] ?? 0) + 1;
  }

  console.log("Decomposed all 45 archived Akashic files:");
  console.log(`  Books:        ${Object.keys(BOOKS).length}`);
  console.log(`  Veils:        ${veilsMap.size}`, byKind);
  console.log(`  Trinity sets: ${trinitySets}`);
  console.log(
    `  Lunar merged: ${lunarStats.mergedCount}, new: ${lunarStats.newCount}`,
  );
  console.log(`  Classes:      ${classCount}`);
  console.log(`  Archetypes:   ${archetypeCount}`);
  console.log(`  Feats:        ${featCount}`);
  console.log(`  Maneuvers:    ${maneuverCount}`);
  console.log(`  Investitures: ${investitureCount}`);
  console.log(
    `  Magic Items:  ${weaponCount + wondrousCount} (${weaponCount} weapons, ${wondrousCount} wondrous)`,
  );
  console.log(`  Articles:     ${articleCount}`);
}

main();
