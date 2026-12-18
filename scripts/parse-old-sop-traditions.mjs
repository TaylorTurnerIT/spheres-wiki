#!/usr/bin/env node
/**
 * Converter for Original Spheres of Power casting traditions, drawbacks, and
 * boons (`old-casting-traditions.txt` + casting sections of `old-technomancy.txt`).
 *
 * Enforces a strict two-phase validate-before-write pipeline:
 *   1. Parse and validate all sections, citations, spheres, CAM/drawback/boon
 *      fields, tradition references, body artifacts, and same-edition ID
 *      collisions in memory.
 *   2. Abort with a nonzero exit code and zero written files if any blocking
 *      issue is found; otherwise write clean Markdown files.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { loadBookMeta } from "./lib/book-meta.mjs";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";
import { kebab } from "./lib/render.mjs";
import { normalizeQuotes } from "./lib/wikidot-markup.mjs";
import {
  buildRepoLinkResolver,
  cleanOldSopBody,
  preprocessOldSopSource,
  stripWikidotColor,
} from "./parse-old-sop.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONTENT_DIR = path.resolve(
  __dirname,
  "../sites/spheres/src/content",
);
const DEFAULT_ARCHIVE_DIR = "/tmp/spheresofpower-wikidot-archive/pages";
const DEFAULT_TRADITIONS_FILE = "old-casting-traditions.txt";
const DEFAULT_TECHNOMANCY_FILE = "old-technomancy.txt";

const nullMap = (entries) => Object.assign(Object.create(null), entries);

// Verified primary Original Handbook for each sphere with unmarked sphere drawbacks.
const PRIMARY_HANDBOOK_BY_SPHERE = nullMap({
  alteration: "shapeshifters-handbook",
  blood: "sanguinists-handbook",
  conjuration: "conjurers-handbook",
  creation: "creators-handbook",
  dark: "nyctomancers-handbook",
  death: "necromancers-handbook",
  destruction: "destroyers-handbook",
  divination: "diviners-handbook",
  enhancement: "enhancers-handbook",
  fate: "auspicians-handbook",
  illusion: "tricksters-handbook",
  life: "vivomancers-handbook",
  light: "illuminators-handbook",
  mind: "mentalists-handbook",
  nature: "geomancers-handbook",
  telekinesis: "telekinetics-handbook",
  time: "chronomancers-handbook",
  war: "battlemages-handbook",
  warp: "worldwalkers-handbook",
  weather: "tempestarians-handbook",
});

const VALID_SPHERES = new Set([
  ...Object.keys(PRIMARY_HANDBOOK_BY_SPHERE),
  "protection",
]);

const CITATION_BOOK_MAP = nullMap({
  core: "spheres-of-power",
  "fey hb": "fey-binders-handbook",
  "abj. hb": "abjurers-handbook",
  "s&p": "champions-of-the-spheres-study-and-practice",
});

// Reused edition-neutral Apocrypha drawbacks: skip cleanly, never duplicate.
const REUSED_APOC_DRAWBACKS = nullMap({
  "expensive-locus": {
    bookSlug: "spheres-apocrypha-casting-traditions",
    drawbackKind: "general",
  },
  "madness-mantra": {
    bookSlug: "spheres-apocrypha-casting-traditions",
    drawbackKind: "general",
  },
  "down-to-earth": {
    bookSlug: "spheres-apocrypha-casting-traditions",
    drawbackKind: "sphere",
    sphere: "creation",
  },
  anemic: {
    bookSlug: "spheres-apocrypha-casting-traditions-2",
    drawbackKind: "general",
  },
  "innate-curse": {
    bookSlug: "spheres-apocrypha-casting-traditions-2",
    drawbackKind: "general",
  },
});

// Mechanically divergent entries split into Ultimate (existing) + Original (-sop).
const SPLIT_APOC_DRAWBACKS = nullMap({
  "charged-spells": {
    bookSlug: "spheres-apocrypha-casting-traditions",
    id: "charged-spells-sop",
  },
  "inward-focus": {
    bookSlug: "spheres-apocrypha-cognition-talents",
    id: "inward-focus-sop",
  },
});

// USoP-absorbed Original [Apoc] drawbacks (all 3 books declare edition: "original").
const ABSORBED_APOC_DRAWBACKS = nullMap({
  "black-spot": "spheres-apocrypha-dark-talents",
  penumbra: "spheres-apocrypha-dark-talents",
  "terrain-casting": "spheres-apocrypha-nature-talents-spirit",
  "limited-nature": "spheres-apocrypha-nature-talents-metal-plant-water",
});

const UNMARKED_GENERAL_DRAWBACK_BOOKS = nullMap({
  "wild-magic-variant": "wild-magic",
});

const UNMARKED_BOON_ROUTING = nullMap({
  atmoturgy: { bookSlug: "tempestarians-handbook", id: "atmoturgy" },
  "sanguine-empowerment": {
    bookSlug: "sanguinists-handbook",
    id: "sanguine-empowerment",
  },
  "wild-surge": {
    bookSlug: "wild-magic",
    id: "wild-surge-sop",
    split: true,
  },
});

const DEFAULT_UNMARKED_BOOK = "spheres-of-power-expanded-options";
const TECHNOMANCY_BOOK = "arcforge-campaign-setting-spheres-of-influence";

// Mixed-edition or editionless books that require explicit `edition: "original"`.
const EXPLICIT_ORIGINAL_EDITION_BOOKS = new Set([
  "abjurers-handbook",
  "champions-of-the-spheres-study-and-practice",
  "spheres-apocrypha-casting-traditions",
  "spheres-apocrypha-cognition-talents",
  "wild-magic",
]);

const PROTECTED_BOOKS = new Set([
  "ultimate-spheres-of-power",
  "mythic-spheres-3",
]);

const ALLOWED_TRADITIONS_SKIP_L1 = new Set([
  "using casting traditions",
  "multiple traditions",
]);

const ALLOWED_TECHNOMANCY_SKIP_L1 = new Set([
  "technomancy advanced talents",
  "new martial talents",
  "feats",
  "archetypes specializing in technomancy",
]);

const ALLOWED_MAGIC_TYPES = new Set(["arcane", "divine", "psychic"]);
const ALLOWED_DRAWBACK_HEADING_PARENS = new Set([
  "requires reanimate",
  "requires warp",
]);

const ABILITY_ALIASES = nullMap({
  str: "str",
  strength: "str",
  dex: "dex",
  dexterity: "dex",
  con: "con",
  constitution: "con",
  int: "int",
  intelligence: "int",
  wis: "wis",
  wisdom: "wis",
  cha: "cha",
  charisma: "cha",
});

// USoP custom traditions (flame-blooded, water-magi, nomad-shamans) carry
// legacy bare refs to these two renamed/removed sphere drawbacks. Suffixing the
// Original files with `-sop` prevents entryIdentity from binding Ultimate
// traditions to Original-only drawbacks.
const ORIGINAL_DISAMBIGUATED_SPHERE_DRAWBACK_IDS = nullMap({
  "focused-weather": "focused-weather-sop",
  "restricted-enhancement": "restricted-enhancement-sop",
});

const DRAWBACK_REF_ALIASES = nullMap({
  "addictive-magic": "addictive-casting",
  "skillful-casting": "skilled-casting",
  "painful-casting": "painful-magic",
  "variant-wild-magic": "wild-magic-variant",
  "focused-casting": "focus-casting",
  "prepared-casting": "prepared-caster",
  "magic-signs": "magical-signs",
  "personal-magic": "personal-magics",
  "obvious-enhancement": "obvious-enhancements",
  "delinquent-enhancement": "delinquent-enhancements",
  "focused-weather": "focused-weather-sop",
  "restricted-enhancement": "restricted-enhancement-sop",
  focus: "focus-casting",
});

const BOON_REF_ALIASES = nullMap({
  "fortified-magic": "fortified-casting",
  "wild-surge": "wild-surge-sop",
});

const BODY_ARTIFACT_PATTERNS = [
  { label: "raw Wikidot link [[[...]]]", re: /\[\[\[[^\]]+\]\]\]/ },
  { label: "raw Wikidot superscript ^^", re: /\^\^/ },
  { label: "raw Wikidot color code ##...##", re: /##[0-9a-fA-F]{6}\|/ },
  { label: "raw Wikidot table ||~", re: /\|\|~/ },
  {
    label: "leaked citation bracket",
    re: /\[(?:Core|Apoc|Abj\.?\s*HB|Fey\s*HB|S&P)\]/i,
  },
  { label: "leaked *Source:* line", re: /^\*Source:/im },
  { label: "raw HTML tag", re: /<\/?[a-zA-Z][^>]*>/ },
];

const INCOMPATIBLE_SENTENCE_PATTERNS = [
  /if you (?:also )?(?:took|have|possess) (?:the )?([^.;,]+?) drawbacks?\b/i,
  /such as (?:the )?([^.;,]+?) drawbacks?\b/i,
  /possess both (?:this(?: drawback)?|the [^.;,]+?) and (?:the )?([^.;,]+?) (?:general )?drawbacks?\b/i,
  /gain both (?:the )?[^.;,]+? and (?:the )?([^.;,]+?) drawbacks?\b/i,
  /may not take (?:the )?([^.;,]+?) drawback if you take\b/i,
];

const DELIMITER_DELTA = { "(": 1, ")": -1, "[": 1, "]": -1 };

// ─── Stage 1: Heading & markup helpers ───────────────────────────────────────

function parseHeadingLine(line) {
  const match = line.match(/^(\+{1,6})\*?\s+(.+)$/);
  if (!match) return null;
  return { level: match[1].length, rawTitle: match[2].trim() };
}

function cleanHeadingText(rawTitle) {
  return normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/\s+/g, " ")
    .trim();
}

function parseEntryHeading(rawTitle, allowedParens = new Set()) {
  const cleaned = cleanHeadingText(rawTitle);
  const brackets = [...cleaned.matchAll(/\[([^\]]+)\]/g)].map((m) =>
    m[1].trim(),
  );
  const sourceKey = brackets.length === 1 ? brackets[0] : null;
  const extraBrackets = brackets.length > 1 ? brackets : [];

  let title = cleaned.replace(/\s*\[[^\]]+\]/g, "").trim();
  const capturedParens = [];
  const unknownParens = [];
  title = title
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      const token = inner.trim();
      if (allowedParens.has(token.toLowerCase())) {
        capturedParens.push(token.toLowerCase());
        return "";
      }
      unknownParens.push(token);
      return full;
    })
    .replace(/\s+/g, " ")
    .trim();

  return {
    name: title,
    id: kebab(title),
    sourceKey,
    extraBrackets,
    capturedParens,
    unknownParens,
  };
}

function recordBodyArtifacts(body, label, ctx) {
  for (const { label: artifact, re } of BODY_ARTIFACT_PATTERNS) {
    if (re.test(body)) {
      pushBlocking(ctx, "bodyArtifacts", `Leaked ${artifact} in ${label}`);
    }
  }
}

function recordHeadingErrors(parsed, kind, ctx) {
  if (parsed.unknownParens.length > 0) {
    pushBlocking(
      ctx,
      "parseErrors",
      `Unknown parenthetical(s) (${parsed.unknownParens.join(", ")}) on ${kind} "${parsed.name}"`,
    );
  }
  if (parsed.extraBrackets.length > 0) {
    pushBlocking(
      ctx,
      "unknownSourceKeys",
      `Ambiguous brackets on ${kind} "${parsed.name}"`,
    );
  }
}

function splitTopLevelCommas(text) {
  const parts = [];
  let current = "";
  let depth = 0;
  for (const ch of text) {
    depth = Math.max(0, depth + (DELIMITER_DELTA[ch] ?? 0));
    if (ch === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findMatchingOpenParen(text) {
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (text[i] === ")") depth += 1;
    else if (text[i] === "(") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractTrailingParens(rawItem) {
  const groups = [];
  let text = rawItem.trim();
  while (text.endsWith(")")) {
    const openIdx = findMatchingOpenParen(text);
    if (openIdx === -1) break;
    groups.unshift(text.slice(openIdx + 1, -1).trim());
    text = text.slice(0, openIdx).trim();
  }
  return { base: text, groups };
}

function pushBlocking(ctx, bucket, message) {
  ctx[bucket].push(message);
  ctx.flagged.push(message);
}

// ─── Stage 2: Book routing ───────────────────────────────────────────────────

function resolveApocDrawback(id, name, ctx) {
  if (REUSED_APOC_DRAWBACKS[id]) {
    return {
      action: "reuse",
      id,
      bookSlug: REUSED_APOC_DRAWBACKS[id].bookSlug,
    };
  }
  if (SPLIT_APOC_DRAWBACKS[id]) {
    return {
      action: "emit",
      split: true,
      id: SPLIT_APOC_DRAWBACKS[id].id,
      bookSlug: SPLIT_APOC_DRAWBACKS[id].bookSlug,
    };
  }
  if (ABSORBED_APOC_DRAWBACKS[id]) {
    return { action: "emit", id, bookSlug: ABSORBED_APOC_DRAWBACKS[id] };
  }
  pushBlocking(
    ctx,
    "unknownSourceKeys",
    `Unmapped [Apoc] drawback "${name}" (${id})`,
  );
  return { action: "error", id, bookSlug: "" };
}

function resolveCitedBook(sourceKey, id, name, kind, ctx) {
  const lower = sourceKey.toLowerCase();
  if (lower === "apoc" && kind !== "boon" && kind !== "tradition") {
    return resolveApocDrawback(id, name, ctx);
  }
  const bookSlug = CITATION_BOOK_MAP[lower];
  if (bookSlug) return { action: "emit", id, bookSlug };
  pushBlocking(
    ctx,
    "unknownSourceKeys",
    `Unknown citation "[${sourceKey}]" on ${kind} "${name}"`,
  );
  return { action: "error", id, bookSlug: "" };
}

function resolveUnmarkedEntry(id, name, kind, sphere, ctx) {
  if (kind === "sphere-drawback") {
    const handbook = PRIMARY_HANDBOOK_BY_SPHERE[sphere];
    if (!handbook) {
      pushBlocking(
        ctx,
        "unknownSourceKeys",
        `Unmarked sphere drawback "${name}" (${sphere}) has no primary handbook`,
      );
      return { action: "error", id, bookSlug: "" };
    }
    return {
      action: "emit",
      id: ORIGINAL_DISAMBIGUATED_SPHERE_DRAWBACK_IDS[id] ?? id,
      bookSlug: handbook,
    };
  }
  if (kind === "general-drawback") {
    return {
      action: "emit",
      id,
      bookSlug: UNMARKED_GENERAL_DRAWBACK_BOOKS[id] ?? DEFAULT_UNMARKED_BOOK,
    };
  }
  if (kind === "boon") {
    const routed = UNMARKED_BOON_ROUTING[id];
    if (routed) {
      return {
        action: "emit",
        id: routed.id,
        bookSlug: routed.bookSlug,
        split: Boolean(routed.split),
      };
    }
  }
  return { action: "emit", id, bookSlug: DEFAULT_UNMARKED_BOOK };
}

function routeEntry(parsed, kind, sphere, ctx) {
  if (parsed.sourceKey) {
    return resolveCitedBook(
      parsed.sourceKey,
      parsed.id,
      parsed.name,
      kind,
      ctx,
    );
  }
  return resolveUnmarkedEntry(parsed.id, parsed.name, kind, sphere, ctx);
}

// ─── Stage 3: Drawback & boon mechanical metadata ────────────────────────────

function extractDrawbackValue(body) {
  return /\bthis(?: drawback)? counts as (?:2|two) drawbacks\b/i.test(body)
    ? 2
    : 1;
}

function extractBoonCost(body) {
  if (/\binstead costs (?:4|four) drawbacks\b/i.test(body)) return 1;
  if (
    /\b(?:costs|counts as) (?:2|two) boons?\b|\bcosts (?:4|four) drawbacks\b/i.test(
      body,
    )
  ) {
    return 2;
  }
  return 1;
}

function extractRepeat(body, type) {
  if (
    type === "drawback" &&
    /\byou may (?:select|take) this drawback (?:twice|a second time)\b/i.test(
      body,
    )
  ) {
    return { max: 2 };
  }
  if (
    type === "boon" &&
    /\bthis boon may be taken multiple times\b/i.test(body)
  ) {
    return { min: 1 };
  }
  return undefined;
}

function normalizeDrawbackAlias(rawName) {
  const cleaned = rawName
    .replace(/\b(?:general|sphere-specific)?\s*drawbacks?\b.*$/i, "")
    .replace(/^the\s+/i, "")
    .trim();
  const id = kebab(cleaned);
  return DRAWBACK_REF_ALIASES[id] ?? id;
}

function splitIncompatNames(fragment) {
  return fragment
    .split(/\s*,\s*|\s+or\s+|\s+and\s+/i)
    .map((part) => part.replace(/^the\s+/i, "").trim())
    .filter(
      (part) =>
        part.length > 0 &&
        !/^(?:any|other|this)\b/i.test(part) &&
        !/\([^)]+\)/.test(part),
    );
}

function extractExplicitIncompatible(body) {
  const match = body.match(/^\*\*Incompatible:\*\*\s*(.+)$/im);
  if (!match) return [];
  return splitIncompatNames(match[1]).map(normalizeDrawbackAlias);
}

function extractSentenceIncompatibles(sentence, selfId) {
  if (!/\b(?:can ?not|may not)\b/i.test(sentence)) return [];
  if (/choose .* as your lost ability|if you have selected /i.test(sentence)) {
    return [];
  }
  const found = [];
  for (const re of INCOMPATIBLE_SENTENCE_PATTERNS) {
    const m = sentence.match(re);
    if (!m) continue;
    for (const candidate of splitIncompatNames(m[1])) {
      const id = normalizeDrawbackAlias(candidate);
      if (id && id !== selfId) found.push(id);
    }
  }
  return found;
}

function extractIncompatible(body, selfId) {
  const sentences = body.split(/(?<=[.!?])\s+|\n+/);
  const prose = sentences.flatMap((s) =>
    extractSentenceIncompatibles(s, selfId),
  );
  const unique = [
    ...new Set([...extractExplicitIncompatible(body), ...prose]),
  ].filter(Boolean);
  return unique.length > 0 ? unique : undefined;
}

function extractRequires(body) {
  const match = body.match(
    /\bmust (?:already )?possess the ([^.;]+?) (drawback|boon) to select this\b/i,
  );
  if (!match) return undefined;
  const kind = match[2].toLowerCase();
  const rawId = kebab(match[1].trim());
  const id =
    kind === "drawback"
      ? (DRAWBACK_REF_ALIASES[rawId] ?? rawId)
      : (BOON_REF_ALIASES[rawId] ?? rawId);
  return { [kind]: id };
}

function extractBoonRules(body) {
  const match = body.match(
    /use your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) as your casting ability modifier if it is higher/i,
  );
  if (!match) return undefined;
  const ability = ABILITY_ALIASES[match[1].toLowerCase()];
  return [{ op: "allow-cam", ability, mode: "if-higher-than-base" }];
}

// ─── Stage 4: Tradition field parsing ────────────────────────────────────────

function stripCamPrefix(cleaned) {
  if (/^highest(?:\s+of)?\s*:/i.test(cleaned)) {
    return {
      mode: "highest",
      remainder: cleaned.replace(/^highest(?:\s+of)?\s*:/i, "").trim(),
    };
  }
  if (/^choose(?:\s+one)?\s*:/i.test(cleaned)) {
    return {
      mode: "choose-one",
      remainder: cleaned.replace(/^choose(?:\s+one)?\s*:/i, "").trim(),
    };
  }
  if (/^fixed\s*:/i.test(cleaned)) {
    return {
      mode: "fixed",
      remainder: cleaned.replace(/^fixed\s*:/i, "").trim(),
    };
  }
  return { mode: "choose-one", remainder: cleaned };
}

export function parseCamField(rawValue) {
  const cleaned = normalizeQuotes(rawValue).trim();
  if (!cleaned) return null;
  const { mode: initialMode, remainder } = stripCamPrefix(cleaned);
  const tokens = remainder
    .split(/\s*(?:,|\/|\bor\b)\s*/i)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const abilities = [];
  for (const token of tokens) {
    const ability = ABILITY_ALIASES[token];
    if (!ability) return null;
    if (!abilities.includes(ability)) abilities.push(ability);
  }
  const mode =
    abilities.length === 1 && !/^choose/i.test(cleaned) ? "fixed" : initialMode;
  return { mode, abilities };
}

function parseSphereQualifier(group) {
  const segments = group
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  let sphere = null;
  const optionParts = [];
  for (const seg of segments) {
    const reqMatch = seg.match(/^requires\s+(.+)$/i);
    if (reqMatch && VALID_SPHERES.has(kebab(reqMatch[1]))) {
      sphere = kebab(reqMatch[1]);
      continue;
    }
    if (VALID_SPHERES.has(kebab(seg))) {
      sphere = kebab(seg);
      continue;
    }
    optionParts.push(seg);
  }
  return { sphere, option: optionParts.join(", ") || undefined };
}

function parseDrawbackQualifiers(groups) {
  let count;
  let sphere;
  const options = [];
  for (const group of groups) {
    if (/^\d+$/.test(group)) {
      count = Number.parseInt(group, 10);
      continue;
    }
    const parsed = parseSphereQualifier(group);
    if (parsed.sphere) sphere = parsed.sphere;
    if (parsed.option) options.push(parsed.option);
  }
  return { count, sphere, option: options.join(", ") || undefined };
}

function parseDrawbackRefToken(rawToken, sourceContext) {
  const stripped = normalizeQuotes(rawToken)
    .replace(/\^\^\d+\^\^/g, "")
    .trim();
  if (!stripped) return null;

  const { base, groups } = extractTrailingParens(stripped);
  const rawId = kebab(base);
  const aliased = DRAWBACK_REF_ALIASES[rawId] ?? rawId;
  const id =
    sourceContext === "technomancy" && aliased === "incompatible-energies"
      ? "incompatible-energies-technomancy"
      : aliased;
  const { count, sphere, option } = parseDrawbackQualifiers(groups);

  return {
    raw: rawToken.trim(),
    id,
    ...(count && count > 1 ? { count } : {}),
    ...(sphere ? { sphere } : {}),
    ...(option ? { option } : {}),
  };
}

function parseBoonRefToken(rawToken) {
  const stripped = normalizeQuotes(rawToken)
    .replace(/\^\^\d+\^\^/g, "")
    .trim();
  if (!stripped) return null;

  const { base, groups } = extractTrailingParens(stripped);
  if (groups.some((g) => g.toLowerCase() === "drawback")) {
    return { isDrawbackFeat: true, name: base };
  }

  const rawId = kebab(base);
  const id = BOON_REF_ALIASES[rawId] ?? rawId;
  const option = groups.length > 0 ? groups.join(", ") : undefined;
  return {
    isDrawbackFeat: false,
    raw: rawToken.trim(),
    id,
    ...(option ? { option } : {}),
  };
}

function matchTraditionFieldLine(trimmed) {
  const plain = trimmed.replace(/^\*\s+/, "");
  const camMatch = plain.match(
    /^\*\*Casting Ability Modifier:?\*\*:?\s*(.+)$/i,
  );
  if (camMatch) return { field: "cam", value: camMatch[1].trim() };

  const dbMatch = plain.match(/^\*\*Drawbacks?:?\*\*:?\s*(.+)$/i);
  if (dbMatch) return { field: "drawbacks", value: dbMatch[1].trim() };

  const boonMatch = plain.match(/^\*\*Boons?:?\*\*:?\s*(.+)$/i);
  if (boonMatch) return { field: "boons", value: boonMatch[1].trim() };

  return null;
}

function collectTraditionDrawbacks(value, sourceContext, tradName, state, ctx) {
  if (/^none\.?$/i.test(value)) return;
  for (const tok of splitTopLevelCommas(value)) {
    const parsedRef = parseDrawbackRefToken(tok, sourceContext);
    if (!parsedRef?.id) {
      pushBlocking(
        ctx,
        "parseErrors",
        `Unparseable drawback "${tok}" on tradition "${tradName}"`,
      );
      continue;
    }
    state.rawDrawbackTokens.push(parsedRef);
  }
}

function collectTraditionBoons(value, tradName, state, ctx) {
  if (/^none\.?$/i.test(value)) return;
  for (const tok of splitTopLevelCommas(value)) {
    const parsedRef = parseBoonRefToken(tok);
    if (!parsedRef) {
      pushBlocking(
        ctx,
        "parseErrors",
        `Unparseable boon "${tok}" on tradition "${tradName}"`,
      );
    } else if (parsedRef.isDrawbackFeat) {
      state.drawbackFeats.push(parsedRef.name);
    } else if (!parsedRef.id) {
      pushBlocking(
        ctx,
        "parseErrors",
        `Unparseable boon "${tok}" on tradition "${tradName}"`,
      );
    } else {
      state.rawBoonTokens.push(parsedRef);
    }
  }
}

function applyTraditionField(fieldHit, sourceContext, tradName, state, ctx) {
  if (fieldHit.field === "cam") {
    const parsedCam = parseCamField(fieldHit.value);
    if (!parsedCam) {
      pushBlocking(
        ctx,
        "parseErrors",
        `Unparseable CAM "${fieldHit.value}" on tradition "${tradName}"`,
      );
    } else {
      state.cam = parsedCam;
    }
    return;
  }
  if (fieldHit.field === "drawbacks") {
    collectTraditionDrawbacks(
      fieldHit.value,
      sourceContext,
      tradName,
      state,
      ctx,
    );
    return;
  }
  collectTraditionBoons(fieldHit.value, tradName, state, ctx);
}

function collectNoteFromLine(trimmed, notes) {
  const noteMatch = trimmed.match(/^\*\*Note:\*\*\s*(.+)$/i);
  if (noteMatch) notes.push(normalizeQuotes(noteMatch[1]).trim());
  const footnoteMatch = trimmed.match(/^\^\^(\d+)\^\^\s+(.+)$/);
  if (footnoteMatch) notes.push(normalizeQuotes(footnoteMatch[2]).trim());
}

function parseTraditionBlock(block, sourceContext, ctx) {
  const parsedHeading = parseEntryHeading(block.rawTitle, ALLOWED_MAGIC_TYPES);
  recordHeadingErrors(parsedHeading, "tradition", ctx);

  const state = {
    cam: { mode: "choose-one", abilities: ["int", "wis", "cha"] },
    rawDrawbackTokens: [],
    rawBoonTokens: [],
    drawbackFeats: [],
    bodyLines: [],
    notes: [],
  };

  for (const rawLine of block.lines) {
    const trimmed = rawLine.trim();
    const fieldHit = matchTraditionFieldLine(trimmed);
    if (fieldHit) {
      applyTraditionField(
        fieldHit,
        sourceContext,
        parsedHeading.name,
        state,
        ctx,
      );
      continue;
    }
    collectNoteFromLine(trimmed, state.notes);
    state.bodyLines.push(rawLine);
  }

  if (state.drawbackFeats.length > 0) {
    const list = state.drawbackFeats.join(", ");
    state.notes.push(`Boons (Drawback Feats): ${list}`);
    state.bodyLines.push("", `**Boons (Drawback Feats):** ${list}`);
  }

  const routed =
    sourceContext === "technomancy"
      ? { action: "emit", id: parsedHeading.id, bookSlug: TECHNOMANCY_BOOK }
      : routeEntry(parsedHeading, "tradition", null, ctx);
  const body = cleanOldSopBody(state.bodyLines.join("\n"), ctx.cleanCtx);
  recordBodyArtifacts(body, `tradition "${parsedHeading.name}"`, ctx);

  const magicType = parsedHeading.capturedParens[0];
  return {
    type: "tradition",
    id: routed.id,
    name: parsedHeading.name,
    bookSlug: routed.bookSlug,
    traditionKind: ctx.standardTraditionIds.has(routed.id)
      ? "standard"
      : "custom",
    ...(magicType ? { magicType } : {}),
    cam: state.cam,
    rawDrawbackTokens: state.rawDrawbackTokens,
    drawbacks: [],
    sphereDrawbacks: [],
    boons: state.rawBoonTokens,
    ...(state.notes.length > 0 ? { notes: state.notes } : {}),
    body,
  };
}

// ─── Stage 5: Drawback & boon block parsing ──────────────────────────────────

function routeDrawbackEntry(parsed, kind, sphere, sourceContext, ctx) {
  if (sourceContext !== "technomancy") {
    return routeEntry(parsed, kind, sphere, ctx);
  }
  const id =
    parsed.id === "incompatible-energies"
      ? "incompatible-energies-technomancy"
      : parsed.id;
  return { action: "emit", id, bookSlug: TECHNOMANCY_BOOK };
}

function buildDrawbackMetadata(body, routed) {
  const meta = { drawbackValue: extractDrawbackValue(body) };
  const repeat = extractRepeat(body, "drawback");
  if (repeat) meta.repeat = repeat;
  const incompatible = extractIncompatible(body, routed.id);
  if (incompatible) meta.incompatible = incompatible;
  const requires = extractRequires(body);
  if (requires) meta.requires = requires;
  if (routed.split) meta.split = true;
  return meta;
}

function prependDrawbackHeadingRequirement(body, kind, capturedParens) {
  if (kind !== "sphere-drawback") return body;
  const requiresReanimate = capturedParens.some((token) =>
    /^requires\s+reanimate$/i.test(token),
  );
  return requiresReanimate ? `*Requires reanimate.*\n\n${body}` : body;
}

function parseDrawbackBlock(block, kind, sphere, sourceContext, ctx) {
  const allowedParens =
    kind === "sphere-drawback" ? ALLOWED_DRAWBACK_HEADING_PARENS : new Set();
  const parsed = parseEntryHeading(block.rawTitle, allowedParens);
  recordHeadingErrors(parsed, "drawback", ctx);

  const routed = routeDrawbackEntry(parsed, kind, sphere, sourceContext, ctx);
  const drawbackKind = kind === "sphere-drawback" ? "sphere" : "general";
  const sphereField = sphere ? { sphere } : {};
  if (routed.action === "reuse") {
    ctx.reused.push({
      type: "drawback",
      id: routed.id,
      name: parsed.name,
      bookSlug: routed.bookSlug,
      drawbackKind,
      ...sphereField,
    });
    return null;
  }

  const cleanedBody = cleanOldSopBody(block.lines.join("\n"), ctx.cleanCtx);
  recordBodyArtifacts(cleanedBody, `drawback "${parsed.name}"`, ctx);
  const body = prependDrawbackHeadingRequirement(
    cleanedBody,
    kind,
    parsed.capturedParens,
  );
  return {
    type: "drawback",
    id: routed.id,
    name: parsed.name,
    bookSlug: routed.bookSlug,
    drawbackKind,
    ...sphereField,
    ...buildDrawbackMetadata(body, routed),
    body,
  };
}

function parseBoonBlock(block, sourceContext, ctx) {
  const parsed = parseEntryHeading(block.rawTitle);
  recordHeadingErrors(parsed, "boon", ctx);

  const routed =
    sourceContext === "technomancy"
      ? { action: "emit", id: parsed.id, bookSlug: TECHNOMANCY_BOOK }
      : routeEntry(parsed, "boon", null, ctx);

  const body = cleanOldSopBody(block.lines.join("\n"), ctx.cleanCtx);
  recordBodyArtifacts(body, `boon "${parsed.name}"`, ctx);
  const repeat = extractRepeat(body, "boon");
  const requires = extractRequires(body);
  const rules = extractBoonRules(body);

  return {
    type: "boon",
    id: routed.id,
    name: parsed.name,
    bookSlug: routed.bookSlug,
    boonCost: extractBoonCost(body),
    ...(repeat ? { repeat } : {}),
    ...(requires ? { requires } : {}),
    ...(rules ? { rules } : {}),
    ...(routed.split ? { split: true } : {}),
    body,
  };
}

// ─── Stage 6: Document section parsers ───────────────────────────────────────

function splitByLevel(lines, level) {
  const sections = [];
  let current = null;
  for (const line of lines) {
    const h = parseHeadingLine(line.trim());
    if (h?.level === level) {
      if (current) sections.push(current);
      current = { rawTitle: h.rawTitle, lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) sections.push(current);
  return sections;
}

function splitEntryBlocks(lines, targetLevel, sectionLabel, ctx) {
  const blocks = [];
  let current = null;
  for (const line of lines) {
    const h = parseHeadingLine(line.trim());
    if (h) {
      if (h.level === targetLevel) {
        if (current) blocks.push(current);
        current = { rawTitle: h.rawTitle, lines: [] };
      } else {
        pushBlocking(
          ctx,
          "unexpectedSections",
          `Unexpected H${h.level} heading "${cleanHeadingText(h.rawTitle)}" inside ${sectionLabel}`,
        );
      }
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) blocks.push(current);
  return blocks;
}

function parseGeneralDrawbacksIntroSection(section, ctx) {
  for (const sub of splitByLevel(section.lines, 3)) {
    const title = cleanHeadingText(sub.rawTitle);
    if (title.toLowerCase() === "balancing drawbacks") continue;
    pushBlocking(
      ctx,
      "unexpectedSections",
      `Unexpected L3 section "${title}" inside General Drawbacks`,
    );
  }
}

function parseSphereDrawbacksSection(section, ctx) {
  for (const sphereSec of splitByLevel(section.lines, 3)) {
    const sphereName = cleanHeadingText(sphereSec.rawTitle);
    const sphereId = kebab(sphereName);
    if (!VALID_SPHERES.has(sphereId)) {
      pushBlocking(
        ctx,
        "unknownSpheres",
        `Unknown sphere section "${sphereName}" (${sphereId})`,
      );
      continue;
    }
    const blocks = splitEntryBlocks(
      sphereSec.lines,
      4,
      `Sphere-Specific Drawbacks/${sphereName}`,
      ctx,
    );
    for (const block of blocks) {
      const entry = parseDrawbackBlock(
        block,
        "sphere-drawback",
        sphereId,
        "casting-traditions",
        ctx,
      );
      if (entry) ctx.drawbacks.push(entry);
    }
  }
}

function parseDrawbacksL1(section, ctx) {
  for (const l2 of splitByLevel(section.lines, 2)) {
    const l2Name = cleanHeadingText(l2.rawTitle);
    const lower = l2Name.toLowerCase();
    if (lower === "general drawbacks") {
      parseGeneralDrawbacksIntroSection(l2, ctx);
    } else if (lower === "list of general drawbacks") {
      for (const block of splitEntryBlocks(l2.lines, 4, l2Name, ctx)) {
        const entry = parseDrawbackBlock(
          block,
          "general-drawback",
          null,
          "casting-traditions",
          ctx,
        );
        if (entry) ctx.drawbacks.push(entry);
      }
    } else if (lower === "sphere-specific drawbacks") {
      parseSphereDrawbacksSection(l2, ctx);
    } else {
      pushBlocking(
        ctx,
        "unexpectedSections",
        `Unexpected L2 section "${l2Name}" inside Drawbacks`,
      );
    }
  }
}

function parseCastingTraditionsSource(rawText, ctx) {
  const sections = splitByLevel(preprocessOldSopSource(rawText).split("\n"), 1);
  if (sections.length === 0) {
    pushBlocking(
      ctx,
      "unexpectedSections",
      "No L1 sections found in old-casting-traditions.txt",
    );
    return;
  }

  for (const sec of sections) {
    const title = cleanHeadingText(sec.rawTitle);
    const lower = title.toLowerCase();
    if (ALLOWED_TRADITIONS_SKIP_L1.has(lower)) continue;

    if (lower === "sample casting traditions") {
      for (const block of splitEntryBlocks(sec.lines, 3, title, ctx)) {
        ctx.traditions.push(
          parseTraditionBlock(block, "casting-traditions", ctx),
        );
      }
    } else if (lower === "drawbacks") {
      parseDrawbacksL1(sec, ctx);
    } else if (lower === "boons") {
      for (const block of splitEntryBlocks(sec.lines, 4, title, ctx)) {
        ctx.boons.push(parseBoonBlock(block, "casting-traditions", ctx));
      }
    } else {
      pushBlocking(
        ctx,
        "unexpectedSections",
        `Unexpected L1 section "${title}" in old-casting-traditions.txt`,
      );
    }
  }
}

const TECHNOMANCY_SECTION_HANDLERS = {
  "new casting boons": (blocks, ctx) => {
    for (const block of blocks) {
      ctx.boons.push(parseBoonBlock(block, "technomancy", ctx));
    }
  },
  "new casting drawbacks": (blocks, ctx) => {
    for (const block of blocks) {
      const entry = parseDrawbackBlock(
        block,
        "general-drawback",
        null,
        "technomancy",
        ctx,
      );
      if (entry) ctx.drawbacks.push(entry);
    }
  },
  "casting traditions": (blocks, ctx) => {
    for (const block of blocks) {
      ctx.traditions.push(parseTraditionBlock(block, "technomancy", ctx));
    }
  },
};

function parseTechnomancySource(rawText, ctx) {
  const sections = splitByLevel(preprocessOldSopSource(rawText).split("\n"), 1);
  for (const sec of sections) {
    const title = cleanHeadingText(sec.rawTitle);
    const lower = title.toLowerCase();
    if (ALLOWED_TECHNOMANCY_SKIP_L1.has(lower)) continue;
    const handler = TECHNOMANCY_SECTION_HANDLERS[lower];
    if (!handler) {
      pushBlocking(
        ctx,
        "unexpectedSections",
        `Unexpected L1 section "${title}" in old-technomancy.txt`,
      );
      continue;
    }
    handler(splitEntryBlocks(sec.lines, 4, `Technomancy/${title}`, ctx), ctx);
  }
}

// ─── Stage 7: Reference resolution & disk collision checks ───────────────────

function buildCatalogIndexes(ctx) {
  const drawbacksById = new Map();
  for (const d of ctx.drawbacks) drawbacksById.set(d.id, d);
  for (const r of ctx.reused) {
    if (r.type === "drawback") drawbacksById.set(r.id, r);
  }
  const boonsById = new Map(ctx.boons.map((b) => [b.id, b]));
  return { drawbacksById, boonsById };
}

function buildRefEntry(ref, sphere) {
  const entry = { id: ref.id };
  if (sphere) entry.sphere = sphere;
  if (ref.count) entry.count = ref.count;
  if (ref.option) entry.option = ref.option;
  return entry;
}

function attachDrawbackRefToTradition(trad, ref, target, ctx) {
  if (target.drawbackKind !== "sphere") {
    trad.drawbacks.push(buildRefEntry(ref));
    return;
  }
  if (ref.sphere && target.sphere && ref.sphere !== target.sphere) {
    pushBlocking(
      ctx,
      "unresolvedRefs",
      `Tradition "${trad.name}" sphere mismatch for "${ref.id}": got ${ref.sphere}, expected ${target.sphere}`,
    );
    return;
  }
  trad.sphereDrawbacks.push(buildRefEntry(ref, target.sphere));
}

function resolveSingleTradition(trad, { drawbacksById, boonsById }, ctx) {
  for (const ref of trad.rawDrawbackTokens) {
    const target = drawbacksById.get(ref.id);
    if (!target) {
      pushBlocking(
        ctx,
        "unresolvedRefs",
        `Tradition "${trad.name}" references unknown Original drawback "${ref.raw}" (resolved id="${ref.id}")`,
      );
      continue;
    }
    attachDrawbackRefToTradition(trad, ref, target, ctx);
  }
  for (const ref of trad.boons) {
    if (!boonsById.has(ref.id)) {
      pushBlocking(
        ctx,
        "unresolvedRefs",
        `Tradition "${trad.name}" references unknown Original boon "${ref.raw}" (resolved id="${ref.id}")`,
      );
    }
  }
}

function checkRequiredTarget(entryLabel, req, catalog, ctx) {
  if (!req) return;
  if (req.drawback && !catalog.drawbacksById.has(req.drawback)) {
    pushBlocking(
      ctx,
      "unresolvedRefs",
      `${entryLabel} requires unknown drawback "${req.drawback}"`,
    );
  }
  if (req.boon && !catalog.boonsById.has(req.boon)) {
    pushBlocking(
      ctx,
      "unresolvedRefs",
      `${entryLabel} requires unknown boon "${req.boon}"`,
    );
  }
}

function validateDrawbackMeta(d, catalog, ctx) {
  for (const inc of d.incompatible ?? []) {
    if (!catalog.drawbacksById.has(inc)) {
      pushBlocking(
        ctx,
        "unresolvedRefs",
        `Drawback "${d.name}" (${d.id}) has unknown incompatible id "${inc}"`,
      );
    }
  }
  checkRequiredTarget(
    `Drawback "${d.name}" (${d.id})`,
    d.requires,
    catalog,
    ctx,
  );
}

function validateAllReferences(ctx, catalog) {
  for (const trad of ctx.traditions) {
    resolveSingleTradition(trad, catalog, ctx);
  }
  for (const d of ctx.drawbacks) {
    validateDrawbackMeta(d, catalog, ctx);
  }
  for (const b of ctx.boons) {
    if (
      b.requires?.drawback &&
      !catalog.drawbacksById.has(b.requires.drawback)
    ) {
      pushBlocking(
        ctx,
        "unresolvedRefs",
        `Boon "${b.name}" (${b.id}) requires unknown drawback "${b.requires.drawback}"`,
      );
    }
  }
}

function loadStandardTraditionIds(contentDir) {
  const ids = new Set();
  if (!contentDir) return ids;
  const dir = path.join(
    contentDir,
    "ultimate-spheres-of-power",
    "power",
    "casting-traditions",
    "traditions",
    "standard",
  );
  if (!fs.existsSync(dir)) return ids;
  for (const file of fs.readdirSync(dir)) {
    if (file.endsWith(".md")) ids.add(path.basename(file, ".md"));
  }
  return ids;
}

function readFrontmatterEdition(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").slice(0, 1024);
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return "";
  const fm = parseYaml(match[1]) ?? {};
  return typeof fm.edition === "string" ? fm.edition : "";
}

function classifyExistingFamily(relPath) {
  if (relPath.includes("/casting-traditions/drawbacks/")) return "drawback";
  if (relPath.includes("/casting-traditions/boons/")) return "boon";
  if (relPath.includes("/casting-traditions/traditions/")) return "tradition";
  return null;
}

function scanBookTraditionFiles(contentDir, bookSlug, bookEdition, idMap) {
  const ctDir = path.join(contentDir, bookSlug, "power", "casting-traditions");
  if (!fs.existsSync(ctDir)) return;
  for (const filePath of getMarkdownFilesRecursively(ctDir, {
    skipQuarantine: true,
  })) {
    const rel = path.relative(contentDir, filePath).replace(/\\/g, "/");
    const family = classifyExistingFamily(rel);
    if (!family) continue;
    const effEdition = readFrontmatterEdition(filePath) || bookEdition;
    if (effEdition === "ultimate") continue;
    const key = `${family}:${path.basename(filePath, ".md")}`;
    const paths = idMap.get(key) ?? new Set();
    paths.add(path.resolve(filePath));
    idMap.set(key, paths);
  }
}

function scanExistingOriginalTraditionIds(contentDir) {
  const idMap = new Map();
  if (!contentDir || !fs.existsSync(contentDir)) return idMap;
  for (const [bookSlug, meta] of loadBookMeta(contentDir).entries()) {
    scanBookTraditionFiles(contentDir, bookSlug, meta.edition ?? "", idMap);
  }
  return idMap;
}

export function buildEntryFilePath(contentDir, entry) {
  const base = path.join(
    contentDir,
    entry.bookSlug,
    "power",
    "casting-traditions",
  );
  if (entry.type === "boon") return path.join(base, "boons", `${entry.id}.md`);
  if (entry.type === "tradition") {
    return path.join(base, "traditions", entry.traditionKind, `${entry.id}.md`);
  }
  if (entry.drawbackKind === "sphere") {
    return path.join(
      base,
      "drawbacks",
      "spheres",
      entry.sphere,
      `${entry.id}.md`,
    );
  }
  return path.join(base, "drawbacks", "general", `${entry.id}.md`);
}

function checkCollisions(entries, contentDir, existingIds, ctx) {
  const seenInBatch = new Map();
  for (const entry of entries) {
    const key = `${entry.type}:${entry.id}`;
    const prev = seenInBatch.get(key);
    if (prev) {
      pushBlocking(
        ctx,
        "idCollisions",
        `Duplicate Original ${entry.type} id "${entry.id}" in batch (${prev.bookSlug} vs ${entry.bookSlug})`,
      );
    } else {
      seenInBatch.set(key, entry);
    }

    if (!contentDir || !entry.bookSlug) continue;
    const diskPaths = existingIds.get(key);
    if (!diskPaths) continue;
    const targetPath = path.resolve(buildEntryFilePath(contentDir, entry));
    for (const diskPath of diskPaths) {
      if (diskPath === targetPath) continue;
      pushBlocking(
        ctx,
        "idCollisions",
        `${entry.type} id "${entry.id}" collides with existing same-edition/shared file ${diskPath}`,
      );
    }
  }
}

// ─── Stage 8: Frontmatter rendering ──────────────────────────────────────────

function yamlQuote(value) {
  return JSON.stringify(String(value));
}

function appendRefListYaml(lines, key, refs) {
  if (!refs || refs.length === 0) {
    lines.push(`${key}: []`);
    return;
  }
  lines.push(`${key}:`);
  for (const ref of refs) {
    lines.push(`  - id: ${ref.id}`);
    if (ref.sphere) lines.push(`    sphere: ${ref.sphere}`);
    if (ref.count && ref.count > 1) lines.push(`    count: ${ref.count}`);
    if (ref.option) lines.push(`    option: ${yamlQuote(ref.option)}`);
  }
}

function appendRepeatYaml(lines, repeat) {
  if (!repeat) return;
  lines.push("repeat:");
  if (repeat.min !== undefined) lines.push(`  min: ${repeat.min}`);
  if (repeat.max !== undefined) lines.push(`  max: ${repeat.max}`);
}

function appendRequiresYaml(lines, requires) {
  if (!requires) return;
  lines.push("requires:");
  for (const [key, val] of Object.entries(requires)) {
    lines.push(`  ${key}: ${val}`);
  }
}

function appendDrawbackYaml(fm, entry) {
  if (entry.drawbackValue > 1) fm.push(`drawbackValue: ${entry.drawbackValue}`);
  appendRepeatYaml(fm, entry.repeat);
  appendRequiresYaml(fm, entry.requires);
  if (entry.incompatible?.length) {
    fm.push("incompatible:");
    for (const inc of entry.incompatible) fm.push(`  - ${inc}`);
  }
}

function appendBoonYaml(fm, entry) {
  if (entry.boonCost > 1) fm.push(`boonCost: ${entry.boonCost}`);
  appendRepeatYaml(fm, entry.repeat);
  appendRequiresYaml(fm, entry.requires);
  if (!entry.rules?.length) return;
  fm.push("rules:");
  for (const rule of entry.rules) {
    fm.push(`  - op: ${rule.op}`);
    if (rule.ability) fm.push(`    ability: ${rule.ability}`);
    if (rule.mode) fm.push(`    mode: ${rule.mode}`);
  }
}

function appendTraditionYaml(fm, entry) {
  if (entry.magicType) fm.push(`magicType: ${entry.magicType}`);
  fm.push("cam:");
  fm.push(`  mode: ${entry.cam.mode}`);
  fm.push(`  abilities: [${entry.cam.abilities.join(", ")}]`);
  appendRefListYaml(fm, "drawbacks", entry.drawbacks);
  appendRefListYaml(fm, "sphereDrawbacks", entry.sphereDrawbacks);
  appendRefListYaml(fm, "boons", entry.boons);
  if (entry.notes?.length) {
    fm.push("notes:");
    for (const note of entry.notes) fm.push(`  - ${yamlQuote(note)}`);
  }
}

const TYPE_YAML_APPENDERS = {
  drawback: appendDrawbackYaml,
  boon: appendBoonYaml,
  tradition: appendTraditionYaml,
};

export function renderEntryMarkdown(entry) {
  const fm = ["---", `id: ${entry.id}`, `name: ${yamlQuote(entry.name)}`];
  if (EXPLICIT_ORIGINAL_EDITION_BOOKS.has(entry.bookSlug)) {
    fm.push('edition: "original"');
  }
  TYPE_YAML_APPENDERS[entry.type]?.(fm, entry);
  fm.push("---");
  return entry.body
    ? `${fm.join("\n")}\n\n${entry.body}\n`
    : `${fm.join("\n")}\n`;
}

// ─── Stage 9: Public pipeline & two-phase writer ─────────────────────────────

export function parseOldSopCastingTraditions(
  traditionsRaw,
  technomancyRaw = "",
  options = {},
) {
  const unmappedLinks = new Set();
  const contentDir = options.contentDir ?? null;
  const ctx = {
    cleanCtx: {
      linkResolver:
        options.linkResolver ??
        buildRepoLinkResolver(options.linkContentDir ?? DEFAULT_CONTENT_DIR),
      unmappedLinks,
    },
    standardTraditionIds:
      options.standardTraditionIds ?? loadStandardTraditionIds(contentDir),
    drawbacks: [],
    boons: [],
    traditions: [],
    reused: [],
    unexpectedSections: [],
    unknownSourceKeys: [],
    unknownSpheres: [],
    parseErrors: [],
    unresolvedRefs: [],
    idCollisions: [],
    bodyArtifacts: [],
    flagged: [],
  };

  if (traditionsRaw) parseCastingTraditionsSource(traditionsRaw, ctx);
  if (technomancyRaw) parseTechnomancySource(technomancyRaw, ctx);

  validateAllReferences(ctx, buildCatalogIndexes(ctx));
  const allEntries = [...ctx.drawbacks, ...ctx.boons, ...ctx.traditions];
  checkCollisions(
    allEntries,
    contentDir,
    scanExistingOriginalTraditionIds(contentDir),
    ctx,
  );

  return {
    drawbacks: ctx.drawbacks,
    boons: ctx.boons,
    traditions: ctx.traditions,
    reused: ctx.reused,
    entries: allEntries,
    unexpectedSections: ctx.unexpectedSections,
    unknownSourceKeys: ctx.unknownSourceKeys,
    unknownSpheres: ctx.unknownSpheres,
    parseErrors: ctx.parseErrors,
    unresolvedRefs: ctx.unresolvedRefs,
    idCollisions: ctx.idCollisions,
    bodyArtifacts: ctx.bodyArtifacts,
    unmappedLinks: [...unmappedLinks].sort(),
    flagged: ctx.flagged,
  };
}

export function hasBlockingIssues(parsed) {
  return [
    parsed.unexpectedSections,
    parsed.unknownSourceKeys,
    parsed.unknownSpheres,
    parsed.parseErrors,
    parsed.unresolvedRefs,
    parsed.idCollisions,
    parsed.bodyArtifacts,
  ].some((list) => list.length > 0);
}

export function buildOutputPlan(parsed, contentDir) {
  return parsed.entries.map((entry) => ({
    type: entry.type,
    drawbackKind: entry.drawbackKind,
    id: entry.id,
    bookSlug: entry.bookSlug,
    split: Boolean(entry.split),
    filePath: buildEntryFilePath(contentDir, entry),
    content: renderEntryMarkdown(entry),
  }));
}

function writeSinglePlannedFile(item, mode) {
  if (PROTECTED_BOOKS.has(item.bookSlug)) {
    throw new Error(`Refusing to write to protected book: ${item.filePath}`);
  }
  if (mode === "dry-run") return "written";
  if (fs.existsSync(item.filePath) && mode !== "force") return "skipped";
  fs.mkdirSync(path.dirname(item.filePath), { recursive: true });
  fs.writeFileSync(item.filePath, item.content, "utf8");
  return "written";
}

export function writeOutputPlan(plan, mode) {
  const tally = { written: 0, skipped: 0 };
  for (const item of plan) {
    tally[writeSinglePlannedFile(item, mode)] += 1;
  }
  return tally;
}

// ─── Stage 10: CLI ───────────────────────────────────────────────────────────

function resolveCliOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      write: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      traditions: { type: "string" },
      technomancy: { type: "string" },
      archive: { type: "string", default: DEFAULT_ARCHIVE_DIR },
      out: { type: "string", default: DEFAULT_CONTENT_DIR },
    },
    strict: true,
  });
  const mode = values.force ? "force" : values.write ? "write" : "dry-run";
  return {
    traditionsPath:
      values.traditions ?? path.join(values.archive, DEFAULT_TRADITIONS_FILE),
    technomancyPath:
      values.technomancy ?? path.join(values.archive, DEFAULT_TECHNOMANCY_FILE),
    contentDir: values.out,
    mode,
  };
}

function summarizeByBook(plan) {
  const counts = {};
  for (const item of plan) {
    counts[item.bookSlug] = (counts[item.bookSlug] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function logSummary(parsed, plan, writeResult) {
  const generalCount = parsed.drawbacks.filter(
    (d) => d.drawbackKind === "general",
  ).length;
  const sphereCount = parsed.drawbacks.length - generalCount;
  const splitCount = plan.filter((p) => p.split).length;
  console.log(
    `[old-casting-traditions] traditions=${parsed.traditions.length} generalDrawbacks=${generalCount} sphereDrawbacks=${sphereCount} boons=${parsed.boons.length} reused=${parsed.reused.length} split=${splitCount} totalFiles=${plan.length} written=${writeResult.written} skipped=${writeResult.skipped}`,
  );
  console.log(`  byBook=${JSON.stringify(summarizeByBook(plan))}`);
  if (parsed.unmappedLinks.length > 0) {
    console.log(`  UNMAPPED LINKS: ${parsed.unmappedLinks.join(" | ")}`);
  }
  for (const note of parsed.flagged) console.warn(`  FLAG: ${note}`);
}

function main() {
  const opts = resolveCliOptions(process.argv.slice(2));
  const traditionsRaw = fs.readFileSync(opts.traditionsPath, "utf8");
  const technomancyRaw = fs.readFileSync(opts.technomancyPath, "utf8");

  const parsed = parseOldSopCastingTraditions(traditionsRaw, technomancyRaw, {
    contentDir: opts.contentDir,
    linkContentDir: DEFAULT_CONTENT_DIR,
  });
  const plan = buildOutputPlan(parsed, opts.contentDir);

  if (hasBlockingIssues(parsed)) {
    logSummary(parsed, plan, { written: 0, skipped: 0 });
    console.error(
      "Aborting before writing files: blocking validation issue(s) encountered.",
    );
    process.exit(1);
  }

  logSummary(parsed, plan, writeOutputPlan(plan, opts.mode));
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}
