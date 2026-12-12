/**
 * Rules that the repo holds as structured frontmatter, not as prose: casting
 * traditions and class statistics. The record must still hold every value.
 */
import { normalizeText } from "./inventory-evidence.mjs";

const LIST_LINE_RE =
  /^[*\s]*\**\s*(?:sphere )?(?:drawbacks?|boons?)\s*:\**\s*(.+)$/i;
/** The record holds these as `cam` and `notes`, in its own words. */
const STRUCTURED_LINE_RE = /casting ability modifier|magic type/i;
const BULLET_LINE_RE = /^\s*\*\s+/;

function listedNames(list) {
  return list
    .replace(/\([^()]*\)|\[[^\]]*\]|\bx\d+\b/gi, "")
    .split(/[,;]/)
    .map(normalizeText)
    .filter(Boolean);
}

/** The phrases of one source line that the record must hold. */
function requiredPhrases(line) {
  if (STRUCTURED_LINE_RE.test(line)) return [];
  const list = line.match(LIST_LINE_RE)?.[1];
  if (list) return listedNames(list);
  return BULLET_LINE_RE.test(line) ? [normalizeText(line)] : [];
}

/** True when the record names every part listed in the source block. */
export function holdsTradition(blockText, doc) {
  const phrases = String(blockText).split("\n").flatMap(requiredPhrases);
  return (
    phrases.length > 0 &&
    phrases.every((phrase) => doc.words.includes(` ${phrase} `))
  );
}

/** Class statistic lines and how frontmatter normalizes each one. */
const CLASS_STATS = [
  [/^hit (?:die|dice)\b/i, /\bd\d+\b/, (value) => `hitdie ${value.slice(1)}`],
  [/^skill (?:ranks|points)\b/i, /\b\d+\b/, (value) => `skillranks ${value}`],
];

/** True when class frontmatter holds the value of a class statistic item. */
export function holdsClassStat(name, blockText, doc) {
  const stat = CLASS_STATS.find(([title]) => title.test(name));
  if (!stat) return false;
  const [, valueRe, phrase] = stat;
  const value = normalizeText(blockText).match(valueRe)?.[0];
  return Boolean(value) && doc.words.includes(` ${phrase(value)} `);
}
