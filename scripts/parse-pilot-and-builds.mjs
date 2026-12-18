#!/usr/bin/env node
/**
 * Two-phase deterministic converter for Phase 3 Wikidot content:
 *   1. Deprecated Pilot sphere (`pilot.txt`) -> `arcforge-campaign-setting-spheres-left-behind/`
 *      (sphere index, 4 base abilities/packages, 27 basic talents, 5 legendary talents,
 *       Conscript & Prodigy class traits, updated `supernatural-pilot-bond` feat).
 *   2. All 22 live community Example Build articles -> `spheres-of-power-wiki/{system}/articles/`.
 *
 * Usage:
 *   bun scripts/parse-pilot-and-builds.mjs [--dry-run | --write]
 *     [--archive-dir <dir>] [--content-dir <dir>]
 *
 * Defaults to `--dry-run`. Phase 1 validates every generated file in memory
 * (IDs, frontmatter, zero raw HTML/Wikidot/banners, word & table conservation).
 * Phase 2 writes to disk only when Phase 1 passes with zero errors.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import {
  formatArchiveEntry,
  slugifyArchiveId,
} from "./lib/wikidot-archive.mjs";
import { convertWikidotTable, normalizeQuotes } from "./lib/wikidot-markup.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const ARCHIVE_DIR_CANDIDATES = [
  path.resolve(__dirname, "../../spheresofpower-wikidot-archive/pages"),
  "/tmp/spheresofpower-wikidot-archive/pages",
];

export const PILOT_BOOK = "arcforge-campaign-setting-spheres-left-behind";
export const WIKI_BOOK = "spheres-of-power-wiki";

/** Collision-safe IDs for Pilot talents whose bare names already exist in Might. */
export const PILOT_TALENT_ID_OVERRIDES = {
  "cruise-control": "cruise-control-pilot",
  "moving-target": "moving-target-pilot",
};

export const PILOT_EXPECTED_IDS = {
  sphere: ["pilot"],
  base: ["adept-pilot", "naval", "stellar", "terrestrial"],
  basic: [
    "assured-repair",
    "bonus-customization",
    "companion-vessel",
    "cruise-control-pilot",
    "damage-deflection",
    "emergency-repair",
    "expanded-piloting",
    "incredible-piloting",
    "head-on-collision",
    "integrated-mech",
    "keep-intact",
    "moving-target-pilot",
    "one-with-the-machine",
    "pilots-savvy",
    "portable-power",
    "quick-patching",
    "rapid-repurposing",
    "ready-for-action",
    "remote-piloting",
    "seize-control",
    "self-destruct-sequence",
    "shattering-crash",
    "speedster",
    "sturdy-pilot",
    "swift-repair",
    "temperature-control",
    "thruster-burn",
  ],
  advanced: [
    "autopilot",
    "brutal-collision",
    "gattai-sequence",
    "hyperwave-signal",
    "personal-starship",
  ],
  classTraits: [
    "conscript-sphere-specialization-pilot",
    "prodigy-integrated-techniques-pilot",
  ],
  feats: ["supernatural-pilot-bond"],
};

export const EXAMPLE_BUILDS = [
  { slug: "assassin-sample-character", system: "champions" },
  { slug: "the-bear-caller", system: "power" },
  { slug: "the-blaster", system: "power" },
  { slug: "the-classic-mage", system: "power" },
  { slug: "the-culinary-specialist", system: "might" },
  { slug: "the-edgewitch", system: "champions" },
  { slug: "the-green-witch", system: "power" },
  { slug: "the-ice-knight", system: "power" },
  { slug: "the-macgyver", system: "champions" },
  { slug: "the-master-of-illusions", system: "power" },
  { slug: "the-master-of-many-forms", system: "power" },
  { slug: "the-master-thief", system: "might" },
  { slug: "the-merry-rider", system: "champions" },
  { slug: "the-mind-mage", system: "power" },
  { slug: "the-mountain", system: "power" },
  { slug: "the-shy-librarian", system: "power" },
  { slug: "the-sniper", system: "might" },
  { slug: "the-unbreakable", system: "might" },
  { slug: "the-veterinarian", system: "might" },
  { slug: "the-walking-hill", system: "might" },
  { slug: "the-wandering-sage", system: "champions" },
  { slug: "the-waterlord", system: "might" },
];

const WIKILINK_TARGETS = new Map([
  ["troubadour", "@champions:class:troubadour"],
  ["divination", "@power:sphere:divination"],
  ["creation", "@power:sphere:creation"],
  ["technician", "@might:class:technician"],
  ["conscript", "@might:class:conscript"],
  ["sentinel", "@might:class:sentinel"],
  ["guardian", "@might:sphere:guardian"],
  ["shield", "@might:sphere:shield"],
  ["enhancement", "@power:sphere:enhancement"],
  ["practitioner feats", "/feats/"],
]);

const SUPERSCRIPT_MAP = {
  A: "ᴬ",
  B: "ᴮ",
  D: "ᴰ",
  E: "ᴱ",
  G: "ᴳ",
  H: "ᴴ",
  I: "ᴵ",
  J: "ᴶ",
  K: "ᴷ",
  L: "ᴸ",
  M: "ᴹ",
  N: "ᴺ",
  O: "ᴼ",
  P: "ᴾ",
  R: "ᴿ",
  T: "ᵀ",
  U: "ᵁ",
  V: "ⱽ",
  W: "ᵂ",
  0: "⁰",
  1: "¹",
  2: "²",
  3: "³",
  4: "⁴",
  5: "⁵",
  6: "⁶",
  7: "⁷",
  8: "⁸",
  9: "⁹",
};

const VALIDATION_PATTERNS = [
  { name: "raw HTML tag", re: /<[a-zA-Z/][^>]*>/ },
  {
    name: "Wikidot directive",
    re: /\[\[(?:\/?(?:module|tabview|tab|toc|div|include|image|collapsible|note|=)|\[)/i,
  },
  { name: "Wikidot color code", re: /##[0-9a-fA-F]{6}\|/ },
  { name: "Wikidot table syntax", re: /\|\|~/ },
  { name: "Wikidot superscript", re: /\^\^[^\s^][^\n^]*\^\^/ },
  { name: "Wikidot italic", re: /(?:^|[^:/a-zA-Z0-9])\/\/[^\s/][^/\n]+\/\// },
  { name: "Wikidot underline", re: /__[^_\n]{2,80}__/ },
  { name: "Wikidot plus heading", re: /^\+{1,6}\*?\s+\S/m },
  { name: "Wikidot 4-dash hr", re: /^-{4,}[ \t]*$/m },
  { name: "Wikidot tilde hr", re: /^~{4,}[ \t]*$/m },
  {
    name: "setext heading",
    re: /^[^\r\n]*\S[^\r\n]*\r?\n[ \t]*(?:---|===)[ \t]*$/m,
  },
  { name: "consecutive/split GFM table", re: /\|\s*\r?\n(?:\s*\r?\n)+\s*\|/ },
  { name: "DTRPG/affiliate banner", re: /drivethrurpg\.com|affiliate_id=/i },
  { name: "body Source line", re: /^\s*(?:\*|\*\*|\^\^)?Source:/im },
];

/** Convert superscript text to Unicode superscripts if representable, else parenthetical. */
export function convertSuperscript(rawTag) {
  const tag = String(rawTag).trim();
  if (!tag) return "";
  const chars = [...tag];
  if (chars.every((ch) => Object.hasOwn(SUPERSCRIPT_MAP, ch))) {
    return chars.map((ch) => SUPERSCRIPT_MAP[ch]).join("");
  }
  return ` (${tag})`;
}

/** Resolve a `[[[target|label]]]` or `[[[target]]]` token to Markdown. */
function replaceWikilink(_match, rawTarget, rawLabel) {
  const display = (rawLabel ?? rawTarget).trim();
  const key = rawTarget.trim().toLowerCase();
  const href = WIKILINK_TARGETS.get(key);
  return href ? `[${display}](${href})` : display;
}

/** Move accidental trailing space inside `**bold **` spans outside the closing `**`. */
function fixInnerBoldSpacing(line) {
  if (!line.includes("**")) return line;
  const parts = line.split("**");
  if (parts.length < 3 || parts.length % 2 === 0) return line;
  for (let i = 1; i < parts.length - 1; i += 2) {
    if (parts[i].endsWith(" ")) {
      parts[i] = parts[i].trimEnd();
      if (!parts[i + 1].startsWith(" ")) {
        parts[i + 1] = ` ${parts[i + 1]}`;
      }
    }
  }
  return parts.join("**");
}

/** Clean inline Wikidot syntax into valid Markdown with zero raw HTML. */
export function cleanWikiInline(rawLine) {
  let line = normalizeQuotes(String(rawLine)).replace(
    /[\u00a0\u202f\u2060]/g,
    " ",
  );
  line = line.replace(/##[^|#\n]+\|([^#\n]+)##/g, "$1");
  line = line.replace(/##[0-9a-fA-F]{6}\|/g, "");
  line = line.replace(/\[\[\[([^\]|]+)(?:\|([^\]]+))?\]\]\]/g, replaceWikilink);
  line = line.replace(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, "[$2]($1)");
  line = line.replace(/\^\^([^\s^][^\n^]*)\^\^/g, (_, tag) =>
    convertSuperscript(tag),
  );
  line = line.replace(/__([^_\n]{1,120})__/g, "**$1**");
  line = line.replace(/(^|[^:/a-zA-Z0-9])\/\/([^\s/][^/\n]*)\/\//g, "$1*$2*");
  line = line.replace(/^--(.+)--$/, "~~$1~~");
  line = fixInnerBoldSpacing(line);
  line = line.replace(/(\*\*[^*\n]+:\*\*)([A-Za-z])/g, "$1 $2");
  line = line.replace(/[ \t]+_[ \t]*$/g, "");
  return line;
}

function processBannerLine(rawLine, state, out) {
  const trimmed = rawLine.trim();
  if (/^\[\[module\b/i.test(trimmed)) {
    state.inModule = true;
    return;
  }
  if (state.inModule) {
    if (/^\[\[\/module\]\]$/i.test(trimmed)) state.inModule = false;
    return;
  }
  if (/^\[\[div\b/i.test(trimmed)) {
    state.inFloatDiv = true;
    return;
  }
  if (!state.inFloatDiv) {
    out.push(rawLine);
    return;
  }
  const closeMatch = trimmed.match(/^\[\[\/div\]\](.*)$/i);
  if (!closeMatch) return;
  state.inFloatDiv = false;
  const trailing = closeMatch[1].trim();
  if (trailing) out.push(trailing);
}

/** Strip `[[module CSS]]...[[/module]]` and floating DTRPG `[[div ...]]...[[/div]]` blocks. */
function stripBannerBlocks(lines) {
  const out = [];
  const state = { inModule: false, inFloatDiv: false };
  for (const rawLine of lines) {
    processBannerLine(rawLine, state, out);
  }
  return out;
}

function collapseBlankLines(lines) {
  const out = [];
  let blankCount = 0;
  for (const line of lines) {
    if (line.trim() === "") {
      blankCount++;
      if (blankCount <= 1) out.push("");
    } else {
      blankCount = 0;
      out.push(line.trimEnd());
    }
  }
  while (out.length > 0 && out[0] === "") out.shift();
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

function pushBulletLine(cleaned, out) {
  const prev = out[out.length - 1] ?? "";
  if (prev.trim() !== "" && !/^\s*- /.test(prev) && !prev.startsWith("|")) {
    out.push("");
  }
  out.push(cleaned);
}

/** Normalize list markers (`* `, `-Word`, `--Word`, `. . text`) in Wikidot lines. */
function normalizeListSyntax(line) {
  if (/^\s*\* /.test(line)) return line.replace(/^(\s*)\* /, "$1- ");
  if (/^ - /.test(line)) return line.slice(1);
  if (/^(?: *\.)+ +/.test(line)) return line.replace(/^(?: *\.)+ +/, "- ");
  if (/^--[A-Za-z]/.test(line) && !line.endsWith("--")) {
    return `  - ${line.slice(2)}`;
  }
  if (/^-[A-Za-z]/.test(line)) return `- ${line.slice(1)}`;
  return line;
}

function extractArchiveHeaders(rawText) {
  const lines = String(rawText).replace(/\r\n?/g, "\n").split("\n");
  let title = "";
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (line.startsWith("title:")) {
      title = normalizeQuotes(line.slice("title:".length)).trim();
      index++;
      continue;
    }
    if (line.startsWith("parent:")) {
      index++;
      continue;
    }
    break;
  }
  return { title, bodyLines: lines.slice(index) };
}

function findMinHeadingDepth(lines) {
  let minDepth = 6;
  for (const line of lines) {
    const match = line.trim().match(/^(\+{1,6})\*?\s+\S/);
    if (match) minDepth = Math.min(minDepth, match[1].length);
  }
  return minDepth;
}

function flushConvertedTable(tableBuffer, out) {
  if (tableBuffer.length === 0) return;
  if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
  for (const row of convertWikidotTable(tableBuffer)) {
    out.push(cleanWikiInline(row));
  }
  tableBuffer.length = 0;
  out.push("");
}

function isSkippableDirective(trimmed) {
  return /^\[\[(?:\/?(?:toc|tabview|tab|=|include|image|f<|f>|size|span|a))\b/i.test(
    trimmed,
  );
}

function ensureBlankBefore(out) {
  if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
}

function formatHeadingLine(match, minDepth, headingOffset, shiftHeadings) {
  const rawLevel = shiftHeadings
    ? match[1].length - minDepth + 2 + headingOffset
    : match[1].length + headingOffset;
  const level = Math.min(Math.max(rawLevel, 2), 6);
  return `${"#".repeat(level)} ${cleanWikiInline(match[2].trim())}`;
}

function appendBodyLine(rawLine, ctx, out) {
  const trimmed = rawLine.trim();
  if (isSkippableDirective(trimmed)) return;
  if (/^(?:-{3,}|~{4,}|={3,})$/.test(trimmed)) {
    ensureBlankBefore(out);
    out.push("---", "");
    return;
  }
  const headingMatch = trimmed.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (headingMatch) {
    ensureBlankBefore(out);
    out.push(
      formatHeadingLine(
        headingMatch,
        ctx.minDepth,
        ctx.headingOffset,
        ctx.shiftHeadings,
      ),
      "",
    );
    return;
  }
  const cleaned = normalizeListSyntax(cleanWikiInline(rawLine));
  if (/^\s*- /.test(cleaned)) pushBulletLine(cleaned, out);
  else out.push(cleaned);
}

/** Convert an array of stripped Wikidot lines into clean Markdown prose. */
function convertLinesToMarkdown(
  lines,
  { headingOffset = 0, shiftHeadings = true } = {},
) {
  const ctx = {
    minDepth: shiftHeadings ? findMinHeadingDepth(lines) : 1,
    headingOffset,
    shiftHeadings,
  };
  const out = [];
  const tableBuffer = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("||")) {
      tableBuffer.push(trimmed);
      continue;
    }
    flushConvertedTable(tableBuffer, out);
    appendBodyLine(rawLine, ctx, out);
  }

  flushConvertedTable(tableBuffer, out);
  return collapseBlankLines(out);
}

/** Extract normalized alphanumeric word tokens for conservation checking. */
export function extractWords(text) {
  return (
    normalizeQuotes(String(text))
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[ᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂ⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (ch) => {
        for (const [plain, sup] of Object.entries(SUPERSCRIPT_MAP)) {
          if (sup === ch) return plain;
        }
        return ch;
      })
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

function countTableRows(lines) {
  return lines.filter((l) => l.trim().startsWith("||")).length;
}

function countMarkdownTableDataRows(markdown) {
  return markdown
    .split("\n")
    .filter(
      (l) => /^\|.*\|$/.test(l.trim()) && !/^\|[\s:|-]+\|$/.test(l.trim()),
    ).length;
}

// ─── Pilot Sphere parser ──────────────────────────────────────────────────────

function splitPilotTabs(rawText) {
  const { bodyLines } = extractArchiveHeaders(rawText);
  const stripped = stripBannerBlocks(bodyLines);
  const authorLines = [];
  const mainLines = [];
  let activeTab = "";

  for (const line of stripped) {
    const trimmed = line.trim();
    if (/^\[\[tab\s+Author's Note\]\]$/i.test(trimmed)) {
      activeTab = "author";
      continue;
    }
    if (/^\[\[tab\s+Spheres Left Behind\]\]$/i.test(trimmed)) {
      activeTab = "main";
      continue;
    }
    if (/^\[\[\/?(?:tabview|tab)\]\]$/i.test(trimmed)) {
      activeTab = "";
      continue;
    }
    if (isSkippableDirective(trimmed)) continue;
    if (activeTab === "author") authorLines.push(line);
    else if (activeTab === "main") mainLines.push(line);
  }
  return { authorLines, mainLines };
}

function parsePilotSubsections(lines) {
  const sections = [];
  let current = { heading: null, level: 0, lines: [] };

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(/^(\+{1,2})\s+(.+)$/);
    if (match) {
      if (current.heading !== null || current.lines.length > 0) {
        sections.push(current);
      }
      current = {
        heading: cleanWikiInline(match[2].trim()),
        level: match[1].length,
        lines: [],
      };
      continue;
    }
    if (/^-{4,}$/.test(trimmed)) continue;
    current.lines.push(line);
  }
  if (current.heading !== null || current.lines.length > 0) {
    sections.push(current);
  }
  return sections;
}

function buildPilotSphereBody({ authorProse, introLines, drawbacks }) {
  const cleanedIntro = convertLinesToMarkdown(introLines, {
    shiftHeadings: false,
  });
  const parts = [
    `> **Author's Note (Deprecated Sphere):** ${authorProse}`,
    cleanedIntro,
    "[Adept Pilot]",
    "## Pilot Packages",
    "[Naval]",
    "[Stellar]",
    "[Terrestrial]",
    "## Sphere-Specific Drawbacks",
  ];
  for (const drawback of drawbacks) {
    parts.push(`### ${drawback.name}`);
    parts.push(drawback.body);
  }
  parts.push(
    "## Related Class Options",
    "- **Conscript:** [Pilot Sphere Specialization](@might:class-trait:conscript-sphere-specialization-pilot)\n- **Prodigy:** [Pilot Integrated Techniques](@champions:class-trait:prodigy-integrated-techniques-pilot)",
  );
  return parts.join("\n\n");
}

function buildPilotTalentEntry(name, tier, rawLines) {
  const rawSlug = slugifyArchiveId(name);
  const id = PILOT_TALENT_ID_OVERRIDES[rawSlug] ?? rawSlug;
  let body = convertLinesToMarkdown(rawLines, { shiftHeadings: false });
  if (id === "autopilot") {
    body = body.replace(
      /\*\*Prerequisite:\*\*\s+cruise control/i,
      "**Prerequisite:** [cruise control](@might:talent:cruise-control-pilot)",
    );
  }
  return {
    relPath: `${PILOT_BOOK}/might/spheres/pilot/talents/${id}.md`,
    kind:
      tier === "base"
        ? "pilot-base"
        : tier === "advanced"
          ? "pilot-advanced"
          : "pilot-basic",
    id,
    content: formatArchiveEntry({
      id,
      name,
      extraFrontmatter: { tier, tags: [] },
      body,
    }),
  };
}

function parsePilotSectionsIntoBuckets(sections) {
  const buckets = {
    introLines: [],
    base: [],
    basic: [],
    advanced: [],
    conscriptLines: [],
    prodigyLines: [],
    drawbacks: [],
    featLines: [],
  };
  let mode = "intro";

  for (const section of sections) {
    if (section.heading === null) {
      buckets.introLines.push(...section.lines);
      continue;
    }
    if (section.level === 1) {
      mode = resolvePilotMode(section.heading);
      if (mode === "prodigy") buckets.prodigyLines.push(...section.lines);
      else if (mode === "feats") buckets.featLines.push(...section.lines);
      continue;
    }
    routePilotSubheading(section, mode, buckets);
  }
  return buckets;
}

function resolvePilotMode(heading) {
  const lower = heading.toLowerCase();
  if (lower === "pilot packages") return "packages";
  if (lower === "pilot talents") return "basic";
  if (lower === "legendary talents") return "advanced";
  if (lower.startsWith("prodigy integrated techniques")) return "prodigy";
  if (lower === "sphere-specific drawbacks") return "drawbacks";
  if (lower === "new feats") return "feats";
  throw new Error(`Unexpected Pilot H1 section: ${heading}`);
}

function routePilotSubheading(section, mode, buckets) {
  if (section.heading.startsWith("Conscript Specialization")) {
    buckets.conscriptLines.push(...section.lines);
    return;
  }
  if (mode === "intro" && section.heading === "Adept Pilot") {
    buckets.base.push(
      buildPilotTalentEntry(section.heading, "base", section.lines),
    );
    return;
  }
  if (mode === "packages") {
    buckets.base.push(
      buildPilotTalentEntry(section.heading, "base", section.lines),
    );
    return;
  }
  if (mode === "basic" || mode === "advanced") {
    buckets[mode].push(
      buildPilotTalentEntry(section.heading, mode, section.lines),
    );
    return;
  }
  if (mode === "drawbacks") {
    buckets.drawbacks.push({
      name: section.heading,
      body: convertLinesToMarkdown(section.lines, { shiftHeadings: false }),
    });
    return;
  }
  throw new Error(`Unexpected Pilot H2 "${section.heading}" in mode "${mode}"`);
}

function buildPilotFeatEntry(featLines) {
  const cleanedLines = featLines.filter(
    (l) => !/^\+{4}\s+Supernatural Pilot Bond/i.test(l.trim()),
  );
  const body = convertLinesToMarkdown(cleanedLines, {
    shiftHeadings: false,
  }).replace(/\bpsicrystalUP\b/g, "psicrystalᵁᴾ");
  return {
    relPath: `${PILOT_BOOK}/might/feats/practitioner/supernatural-pilot-bond.md`,
    kind: "pilot-feat",
    id: "supernatural-pilot-bond",
    content: formatArchiveEntry({
      id: "supernatural-pilot-bond",
      name: "Supernatural Pilot Bond",
      extraFrontmatter: {
        sphere: "pilot",
        tags: ["practitioner"],
        tier: "feat",
        summary:
          "Grant any mech or vehicle you pilot the share spells ability of a familiar and share powers of a psicrystal.",
      },
      body,
    }),
  };
}

/** Parse `pilot.txt` into all target Markdown entries and source word stats. */
export function parsePilotArchive(rawText) {
  const { authorLines, mainLines } = splitPilotTabs(rawText);
  const authorProse = authorLines
    .filter((l) => !/^\+\s+Author's Note/i.test(l.trim()))
    .map((l) => cleanWikiInline(l).trim())
    .filter(Boolean)
    .join(" ");

  const sections = parsePilotSubsections(mainLines);
  const buckets = parsePilotSectionsIntoBuckets(sections);

  const sphereEntry = {
    relPath: `${PILOT_BOOK}/might/spheres/pilot/pilot.md`,
    kind: "pilot-sphere",
    id: "pilot",
    content: formatArchiveEntry({
      id: "pilot",
      name: "Pilot",
      extraFrontmatter: {
        icon: "pilot",
        description:
          "Pilots excel at getting the most out of whatever vehicle they command, be it a motorbike, a flying galleon, or a starfaring dreadnought.",
        tags: [],
        sectionDefinitions: [
          {
            label: "Talents",
            categories: [
              { label: "Pilot Talents", tiers: ["basic"] },
              { label: "Legendary Talents", tiers: ["advanced"] },
            ],
          },
          {
            label: "Feats",
            categories: [{ label: "Pilot Feats", tiers: ["feat"] }],
          },
        ],
      },
      body: buildPilotSphereBody({
        authorProse,
        introLines: buckets.introLines,
        drawbacks: buckets.drawbacks,
      }),
    }),
  };

  const conscriptTrait = {
    relPath: `${PILOT_BOOK}/might/class-traits/conscript/conscript-sphere-specialization-pilot.md`,
    kind: "pilot-class-trait",
    id: "conscript-sphere-specialization-pilot",
    content: formatArchiveEntry({
      id: "conscript-sphere-specialization-pilot",
      name: "Pilot Sphere Specialization",
      extraFrontmatter: {
        className: "conscript",
        featureId: "conscript-list-of-sphere-specializations",
        tags: [],
      },
      body: convertLinesToMarkdown(buckets.conscriptLines, {
        shiftHeadings: false,
      }),
    }),
  };

  const prodigyTrait = {
    relPath: `${PILOT_BOOK}/champions/class-traits/prodigy/prodigy-integrated-techniques-pilot.md`,
    kind: "pilot-class-trait",
    id: "prodigy-integrated-techniques-pilot",
    content: formatArchiveEntry({
      id: "prodigy-integrated-techniques-pilot",
      name: "Pilot Integrated Techniques",
      extraFrontmatter: {
        className: "prodigy",
        featureId: "prodigy-integrated-techniques",
        tags: [],
      },
      body: convertLinesToMarkdown(buckets.prodigyLines, {
        shiftHeadings: false,
      }),
    }),
  };

  const featEntry = buildPilotFeatEntry(buckets.featLines);
  const files = [
    sphereEntry,
    ...buckets.base,
    ...buckets.basic,
    ...buckets.advanced,
    conscriptTrait,
    prodigyTrait,
    featEntry,
  ];

  const sourceWordCount = extractWords(
    [...authorLines, ...mainLines].map((l) => cleanWikiInline(l)).join("\n"),
  ).length;
  const emittedWordCount = files.reduce(
    (sum, file) =>
      sum + extractWords(file.content.replace(/^---[\s\S]*?---/, "")).length,
    0,
  );
  const sourceTableRows = countTableRows([...authorLines, ...mainLines]);
  const emittedTableRows = files.reduce(
    (sum, file) => sum + countMarkdownTableDataRows(file.content),
    0,
  );

  return {
    files,
    stats: {
      sourceWordCount,
      emittedWordCount,
      sourceTableRows,
      emittedTableRows,
    },
  };
}

// ─── Example Build parser ─────────────────────────────────────────────────────

/** Parse one archive example-build `.txt` file into a validated article entry. */
export function parseExampleBuildArchive(slug, system, rawText) {
  const { title, bodyLines } = extractArchiveHeaders(rawText);
  const stripped = stripBannerBlocks(bodyLines);
  const body = convertLinesToMarkdown(stripped, { shiftHeadings: true });
  const name = title || slug;
  const relPath = `${WIKI_BOOK}/${system}/articles/${slug}.md`;
  const content = formatArchiveEntry({
    id: slug,
    name,
    extraFrontmatter: { tags: [] },
    body,
  });

  const sourceWordCount = extractWords(
    stripped
      .filter((l) => !isSkippableDirective(l.trim()))
      .map((l) => cleanWikiInline(l))
      .join("\n"),
  ).length;
  const emittedWordCount = extractWords(body).length;
  const sourceTableRows = countTableRows(stripped);
  const emittedTableRows = countMarkdownTableDataRows(body);

  return {
    file: { relPath, kind: "example-build", id: slug, system, content },
    stats: {
      slug,
      sourceWordCount,
      emittedWordCount,
      sourceTableRows,
      emittedTableRows,
    },
  };
}

// ─── Phase-1 Validation ───────────────────────────────────────────────────────

function validateSingleFile(file) {
  const errors = [];
  const fmMatch = file.content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!fmMatch) return [`${file.relPath}: missing frontmatter block`];

  const frontmatter = parseYaml(fmMatch[1]) ?? {};
  const body = fmMatch[2];
  const fileSlug = path.basename(file.relPath, ".md");

  if (Object.hasOwn(frontmatter, "system")) {
    errors.push(`${file.relPath}: forbidden "system" key in frontmatter`);
  }
  if (frontmatter.id !== fileSlug) {
    errors.push(
      `${file.relPath}: id "${frontmatter.id}" does not match filename "${fileSlug}"`,
    );
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fileSlug)) {
    errors.push(`${file.relPath}: filename is not lowercase kebab-case`);
  }

  for (const rule of VALIDATION_PATTERNS) {
    if (rule.re.test(body)) {
      errors.push(`${file.relPath}: failed markup check (${rule.name})`);
    }
  }
  return errors;
}

function compareExpectedIdSet(label, actualIds, expectedIds, errors) {
  const actualSet = new Set(actualIds);
  const expectedSet = new Set(expectedIds);
  for (const id of expectedSet) {
    if (!actualSet.has(id)) errors.push(`Missing expected ${label} id: ${id}`);
  }
  for (const id of actualSet) {
    if (!expectedSet.has(id)) errors.push(`Unexpected ${label} id: ${id}`);
  }
}

function groupIdsByKind(files, errors) {
  const byKind = new Map();
  const seenOutputPaths = new Set();
  for (const file of files) {
    if (seenOutputPaths.has(file.relPath)) {
      errors.push(`Duplicate planned output path: ${file.relPath}`);
    } else {
      seenOutputPaths.add(file.relPath);
    }
    errors.push(...validateSingleFile(file));
    const list = byKind.get(file.kind) ?? [];
    list.push(file.id);
    byKind.set(file.kind, list);
  }
  return byKind;
}

function validateExpectedIdGroups(byKind, errors) {
  const specs = [
    ["pilot sphere", "pilot-sphere", PILOT_EXPECTED_IDS.sphere],
    ["pilot base", "pilot-base", PILOT_EXPECTED_IDS.base],
    ["pilot basic", "pilot-basic", PILOT_EXPECTED_IDS.basic],
    ["pilot advanced", "pilot-advanced", PILOT_EXPECTED_IDS.advanced],
    ["pilot class trait", "pilot-class-trait", PILOT_EXPECTED_IDS.classTraits],
    ["pilot feat", "pilot-feat", PILOT_EXPECTED_IDS.feats],
    ["example-build", "example-build", EXAMPLE_BUILDS.map((b) => b.slug)],
  ];
  for (const [label, kind, expected] of specs) {
    compareExpectedIdSet(label, byKind.get(kind) ?? [], expected, errors);
  }
}

function validateConservationStats(pilotStats, buildStats, errors) {
  if (
    pilotStats.emittedWordCount < Math.floor(pilotStats.sourceWordCount * 0.95)
  ) {
    errors.push(
      `Pilot word conservation failed: source=${pilotStats.sourceWordCount}, emitted=${pilotStats.emittedWordCount}`,
    );
  }
  if (pilotStats.emittedTableRows !== pilotStats.sourceTableRows) {
    errors.push(
      `Pilot table conservation failed: source=${pilotStats.sourceTableRows}, emitted=${pilotStats.emittedTableRows}`,
    );
  }
  for (const stat of buildStats) {
    if (stat.emittedWordCount !== stat.sourceWordCount) {
      errors.push(
        `Example build "${stat.slug}" word count mismatch: source=${stat.sourceWordCount}, emitted=${stat.emittedWordCount}`,
      );
    }
    if (stat.emittedTableRows !== stat.sourceTableRows) {
      errors.push(
        `Example build "${stat.slug}" table rows mismatch: source=${stat.sourceTableRows}, emitted=${stat.emittedTableRows}`,
      );
    }
  }
}

/** Validate all planned Pilot + Example Build files and conservation stats. */
export function validatePlannedPlan(plan) {
  const errors = [];
  const byKind = groupIdsByKind(plan.files, errors);
  validateExpectedIdGroups(byKind, errors);
  validateConservationStats(plan.pilotStats, plan.buildStats, errors);
  return errors;
}

/** Build the complete in-memory Phase-1 plan from an archive pages directory. */
export function planAllFiles(archiveDir) {
  const pilotRaw = fs.readFileSync(path.join(archiveDir, "pilot.txt"), "utf8");
  const pilot = parsePilotArchive(pilotRaw);
  const buildFiles = [];
  const buildStats = [];

  for (const build of EXAMPLE_BUILDS) {
    const raw = fs.readFileSync(
      path.join(archiveDir, `${build.slug}.txt`),
      "utf8",
    );
    const parsed = parseExampleBuildArchive(build.slug, build.system, raw);
    buildFiles.push(parsed.file);
    buildStats.push(parsed.stats);
  }

  return {
    files: [...pilot.files, ...buildFiles],
    pilotStats: pilot.stats,
    buildStats,
  };
}

function resolveArchiveDir(explicitDir) {
  if (explicitDir) return path.resolve(explicitDir);
  for (const candidate of ARCHIVE_DIR_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Archive directory not found. Pass --archive-dir <path>. Checked: ${ARCHIVE_DIR_CANDIDATES.join(", ")}`,
  );
}

function writePlannedFiles(files, contentDir) {
  for (const file of files) {
    const outPath = path.join(contentDir, file.relPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, file.content, "utf8");
  }
}

function main() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      "archive-dir": { type: "string" },
      "content-dir": { type: "string" },
    },
  });

  const archiveDir = resolveArchiveDir(values["archive-dir"]);
  const contentDir = values["content-dir"]
    ? path.resolve(values["content-dir"])
    : DEFAULT_CONTENT_DIR;

  const plan = planAllFiles(archiveDir);
  const errors = validatePlannedPlan(plan);

  if (errors.length > 0) {
    console.error(`Phase 1 validation FAILED with ${errors.length} error(s):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(
    `Phase 1 validation passed: ${plan.files.length} files planned ` +
      `(Pilot: ${plan.pilotStats.emittedWordCount}/${plan.pilotStats.sourceWordCount} words; ` +
      `22 builds: 100% word/table conservation).`,
  );

  if (values.write && !values["dry-run"]) {
    writePlannedFiles(plan.files, contentDir);
    console.log(
      `Phase 2 complete: wrote ${plan.files.length} files under ${contentDir}.`,
    );
  } else {
    console.log("Dry-run mode: no files written. Pass --write to emit files.");
  }
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main();
}
