import { stripBodySource } from "@spheres-wiki/core/lib/renderBody";

const PROMOTED_HEADING_RE =
  /^\*\*(Description|Construction Requirements|Construction|Destruction|Resonance)\*\*\s*:?\s*$/i;

const CREATURE_SECTION_RE =
  /^\*\*(Defense|Offense|Statistics|Martial|Magic|Special Abilities|Ecology)\*\*\s*:?\s*$/i;

const ITEM_STAT_PREFIX_RE =
  /^\*\*(?:Aura|Slot|Price|CL|Caster Level|Weight|Range|Spell Points|SP|Scaling|Cost|Addiction|Duration|Cracked\s*[—–-]\s*Price|Flawed\s*[—–-]\s*Price|Total Bonus|Imperfection|Alignment|Senses|Int|Wis|Cha|Communication|Ego)\b[^*]*\*\*/i;

const CREATURE_STAT_PREFIX_RE =
  /^\*\*(?:XP|Init|AC|hp|Fort|Ref|Will|Defensive Abilities|DR|SR|Immune|Weaknesses|Speed|Melee|Ranged|Space|Reach|Special Attacks|Caster Level|MSB|MSD|Concentration|Tradition|PAM|CAM|Spell Points|Str|Dex|Con|Int|Wis|Cha|Base Atk|CMB|CMD|Feats|Associated Feats|Skills|Languages|SQ|Purpose|Other Tricks|Environment|Organization|Treasure)\b[^*]*\*\*/i;

const SPHERE_ABILITY_PREFIX_RE =
  /^\*\*[A-Z][A-Za-z\s'-]+\s+Sphere\*\*(?:\s*[-–:]|\s*$)/;

const LEVEL_TIER_STAT_RE =
  /^\*\*\d+(?:st|nd|rd|th)\s+Level(?:\s*[-–]\s*[\d,]+\s*gp)?\s*:?\*\*/i;

const UNBOLDED_STAT_LINE_RE =
  /^(?:Price|Cost)\s+[^;\n]+;\s*(?:Slot|Feats|CL|CL\/ML|Spells)\b/i;

const ALIGNMENT_SIZE_TYPE_RE =
  /^(?:LG|LN|LE|NG|N|NE|CG|CN|CE)\s+(?:Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan|Colossal)\s+\S/;

const CREATURE_HEADER_FOLLOWUP_RE =
  /^(?:(?:LG|LN|LE|NG|N|NE|CG|CN|CE)\s+(?:Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan|Colossal)\s+\S|XP\s+[\d,]+|Bipedal companion|(?:Female|Male)\s+\S)/i;

const CREATURE_SUBLINE_RE =
  /^(?:\.\s+\S|divine\s*\(|sweep\s+[+-]\d+|XP\s+[\d,]+$|Bipedal companion$|(?:Female|Male)\s+sphere\s+)/;

const FENCE_RE = /^(?:```|~~~)/;
const HEADING_RE = /^#{1,6}\s/;
const TABLE_RE = /^\|/;
const LIST_RE = /^(?:[-*+]|\d+\.)\s+/;
const BLOCKQUOTE_RE = /^>/;
const STANDALONE_BOLD_RE = /^\*\*[^*]+\*\*\s*$/;

type LineKind =
  | "blank"
  | "fence"
  | "heading"
  | "table"
  | "list"
  | "blockquote"
  | "creature-section"
  | "stat"
  | "prose";

interface ClassifiedLine {
  kind: LineKind;
  text: string;
}

const STAT_LINE_PATTERNS = [
  ITEM_STAT_PREFIX_RE,
  CREATURE_STAT_PREFIX_RE,
  SPHERE_ABILITY_PREFIX_RE,
  LEVEL_TIER_STAT_RE,
  UNBOLDED_STAT_LINE_RE,
  ALIGNMENT_SIZE_TYPE_RE,
  CREATURE_SUBLINE_RE,
];

function isStatLine(
  trimmed: string,
  nextTrimmed: string,
  inCreatureSection: boolean,
): boolean {
  if (inCreatureSection) return true;
  if (STAT_LINE_PATTERNS.some((re) => re.test(trimmed))) return true;

  return (
    STANDALONE_BOLD_RE.test(trimmed) &&
    CREATURE_HEADER_FOLLOWUP_RE.test(nextTrimmed)
  );
}

function canonicalHeadingTitle(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === "construction requirements") return "Construction Requirements";
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

const LINE_KIND_RULES: Array<{
  re: RegExp;
  kind: LineKind;
  keepRaw?: boolean;
}> = [
  { re: HEADING_RE, kind: "heading" },
  { re: TABLE_RE, kind: "table", keepRaw: true },
  { re: LIST_RE, kind: "list", keepRaw: true },
  { re: BLOCKQUOTE_RE, kind: "blockquote", keepRaw: true },
  { re: CREATURE_SECTION_RE, kind: "creature-section" },
];

function classifyLine(
  line: string,
  nextTrimmed: string,
  inFence: boolean,
  inCreatureSection: boolean,
): ClassifiedLine {
  if (inFence) return { kind: "fence", text: line };
  const trimmed = line.trim();
  if (!trimmed) return { kind: "blank", text: "" };

  const promotedMatch = trimmed.match(PROMOTED_HEADING_RE);
  if (promotedMatch) {
    return {
      kind: "heading",
      text: `### ${canonicalHeadingTitle(promotedMatch[1])}`,
    };
  }

  for (const rule of LINE_KIND_RULES) {
    if (rule.re.test(trimmed)) {
      return { kind: rule.kind, text: rule.keepRaw ? line : trimmed };
    }
  }

  const kind = isStatLine(trimmed, nextTrimmed, inCreatureSection)
    ? "stat"
    : "prose";
  return { kind, text: trimmed };
}

const SAME_BLOCK_KINDS = new Set<LineKind>(["table", "list", "blockquote"]);

function isStatFamily(kind: LineKind): boolean {
  return kind === "stat" || kind === "creature-section";
}

function separatorBetween(
  prev: ClassifiedLine,
  curr: ClassifiedLine,
): "newline" | "hard-break" | "blank-line" {
  if (prev.kind === "fence" || curr.kind === "fence") return "newline";
  if (prev.kind === curr.kind && SAME_BLOCK_KINDS.has(curr.kind)) {
    return "newline";
  }
  if (curr.kind === "creature-section") return "blank-line";
  if (isStatFamily(prev.kind) && isStatFamily(curr.kind)) {
    return "hard-break";
  }
  return "blank-line";
}

function classifyAllLines(lines: string[]): ClassifiedLine[] {
  const classified: ClassifiedLine[] = [];
  let inFence = false;
  let inCreatureSection = false;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (FENCE_RE.test(trimmed)) {
      inFence = !inFence;
      inCreatureSection = false;
      classified.push({ kind: "fence", text: raw });
      continue;
    }
    const nextTrimmed = (lines[i + 1] ?? "").trim();
    const item = classifyLine(raw, nextTrimmed, inFence, inCreatureSection);
    if (item.kind === "creature-section") {
      inCreatureSection = true;
    } else if (item.kind === "blank" || item.kind === "heading") {
      inCreatureSection = false;
    }
    classified.push(item);
  }
  return classified;
}

/**
 * Formats legacy single-newline magic item statblocks and section labels into
 * clean GFM blocks so consecutive stat lines stack with hard breaks (`<br>`),
 * `**Description**` / `**Construction Requirements**` become `###` headings,
 * and statblocks never collapse into run-on paragraphs.
 */
export function formatMagicItemBody(rawBody: string): string {
  const cleaned = stripBodySource(rawBody.replace(/\r\n/g, "\n")).trim();
  if (!cleaned) return "";

  const classified = classifyAllLines(cleaned.split("\n"));
  const out: string[] = [];
  let prevNonBlank: ClassifiedLine | null = null;

  for (const item of classified) {
    if (item.kind === "blank") {
      if (out.length > 0 && out[out.length - 1] !== "") {
        out.push("");
      }
      prevNonBlank = null;
      continue;
    }

    if (prevNonBlank !== null) {
      const sep = separatorBetween(prevNonBlank, item);
      if (sep === "hard-break") {
        const lastIdx = out.length - 1;
        out[lastIdx] = `${out[lastIdx].replace(/\s+$/, "")}  `;
      } else if (sep === "blank-line") {
        out.push("");
      }
    }

    out.push(item.text);
    prevNonBlank = item;
  }

  return out.join("\n").trim();
}
