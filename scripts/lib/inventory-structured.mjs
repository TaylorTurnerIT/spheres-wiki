/**
 * Rules that the repo holds as structured frontmatter, not as prose: casting
 * traditions and class statistics. Every value must still match strictly.
 */
import { analyzeTokenDiff, tokenizeRules } from "./entry-validation-diff.mjs";
import { normalizeText } from "./inventory-evidence.mjs";

const LIST_LINE_RE =
  /^[*\s]*(?:\*{1,2}|__)?\s*(?:sphere )?(?:drawbacks?|boons?)\s*:\**\s*(.+)$|^[*\s]*\*\*(?:sphere )?(?:drawbacks?|boons?)\*\*\s+(.+)$/i;
const MAGIC_TYPE_LINE_RE = /^[*\s]*\**\s*magic type\s*:\**\s*(.+)$/i;
const CAM_LINE_RE = /^[*\s]*\**\s*casting ability modifier\s*:\**\s*(.+)$/i;
const DRAWBACK_LINE_RE =
  /^[*\s]*(?:\*{1,2}|__)?\s*(?:sphere )?drawbacks?\s*:\**\s*(.+)$|^[*\s]*\*\*(?:sphere )?drawbacks?\*\*\s+(.+)$/i;
const BOON_LINE_RE =
  /^[*\s]*(?:\*{1,2}|__)?\s*boons?\s*:\**\s*(.+)$|^[*\s]*\*\*boons?\*\*\s+(.+)$/i;
const NOTE_LINE_RE = /^[*\s]*\**\s*note\s*:\**\s*(.+)$/i;
const VAR_BOON_LINE_RE = /^[*\s]*\**\s*variable boons?\s*:\**\s*(.+)$/i;
const STRUCTURED_LINE_RE = /casting ability modifier|magic type/i;
const BULLET_LINE_RE = /^\s*\*\s+/;
const SP_CLAUSE_RE = /\+\s*\d+|spell point/i;

const ABILITY_WORDS = [
  ["strength", "str"],
  ["dexterity", "dex"],
  ["constitution", "con"],
  ["intelligence", "int"],
  ["wisdom", "wis"],
  ["charisma", "cha"],
];

const SPHERE_NAMES = new Set([
  "alteration",
  "blood",
  "conjuration",
  "creation",
  "dark",
  "death",
  "destruction",
  "divination",
  "enhancement",
  "fate",
  "illusion",
  "life",
  "light",
  "mana",
  "mind",
  "nature",
  "protection",
  "telekinesis",
  "time",
  "war",
  "warp",
  "weather",
]);

/** Wikidot `Caffiend` entry wrote `Rigorous Concentrating` for `Rigorous Concentration`. */
const TRADITION_TYPO_ALIASES = new Map([
  ["rigorous concentrating", "rigorous concentration"],
  ["delinquent enhancements", "delinquent enhancement"],
  ["addictive magic", "addictive casting"],
  ["skillful casting", "skilled casting"],
  ["personal magic", "personal magics"],
  ["fortified magic", "fortified casting"],
  ["painful casting", "painful magic"],
  ["variant wild magic", "wild magic variant"],
  ["obvious enhancement", "obvious enhancements"],
  ["focused casting", "focus casting"],
  ["prepared casting", "prepared caster"],
  ["magic signs", "magical signs"],
]);

const WORD_TO_DIGIT = new Map([
  ["zero", "0"],
  ["one", "1"],
  ["two", "2"],
  ["three", "3"],
  ["four", "4"],
  ["five", "5"],
  ["six", "6"],
  ["seven", "7"],
  ["eight", "8"],
  ["nine", "9"],
  ["ten", "10"],
  ["eleven", "11"],
  ["twelve", "12"],
]);

function stripAllParens(text) {
  let cur = String(text);
  let next = cur.replace(/\([^()]*\)/g, "");
  while (next !== cur) {
    cur = next;
    next = cur.replace(/\([^()]*\)/g, "");
  }
  return cur.replace(/\[[^\]]*\]/g, "");
}

function canonicalTraditionName(raw) {
  const norm = normalizeText(raw);
  return TRADITION_TYPO_ALIASES.get(norm) ?? norm;
}

function nextParenDepth(ch, depth) {
  if (ch === "(") return depth + 1;
  if (ch === ")" && depth > 0) return depth - 1;
  return depth;
}

function splitAtDepthZero(text, matchAt) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    depth = nextParenDepth(text[i], depth);
    if (depth !== 0) continue;
    const sep = matchAt(text, i);
    if (!sep) continue;
    const piece = text.slice(start, i).trim();
    if (piece) parts.push({ text: piece, sep: sep.tag });
    i += sep.len - 1;
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail) parts.push({ text: tail, sep: null });
  return parts;
}

/** Split `text` at top-level (paren depth 0) commas and semicolons. */
function splitTopLevelCommas(text) {
  return splitAtDepthZero(text, (str, i) =>
    str[i] === "," || str[i] === ";" ? { len: 1, tag: str[i] } : null,
  ).map((p) => p.text);
}

/** Split `text` at top-level ` and ` / ` or ` conjunctions. */
function splitTopLevelConjunction(text) {
  return splitAtDepthZero(text, (str, i) => {
    const m = str.slice(i).match(/^\s+(and|or)\s+/i);
    return m ? { len: m[0].length, tag: m[1].toLowerCase() } : null;
  }).map(({ text: partText, sep }) => ({ text: partText, conj: sep }));
}

/** Extract trailing balanced `(...)` groups from an item string. */
function extractTrailingParens(raw) {
  let rest = raw.trim().replace(/\.$/, "").trim();
  const groups = [];
  while (rest.endsWith(")")) {
    let depth = 0;
    let openIdx = -1;
    for (let i = rest.length - 1; i >= 0; i--) {
      if (rest[i] === ")") depth++;
      else if (rest[i] === "(") {
        depth--;
        if (depth === 0) {
          openIdx = i;
          break;
        }
      }
    }
    if (openIdx < 0) break;
    groups.unshift(rest.slice(openIdx + 1, -1).trim());
    rest = rest.slice(0, openIdx).trim();
  }
  return { base: rest, groups };
}

function expandClause(clause, hasSingleMatch) {
  const { base, groups } = extractTrailingParens(clause);
  const wholeName = canonicalTraditionName(base);
  if (hasSingleMatch(wholeName)) return [{ text: clause, isChoice: false }];

  const parts = splitTopLevelConjunction(base);
  if (parts.length <= 1) return [{ text: clause, isChoice: false }];

  const isChoice = parts.some((p) => p.conj === "or");
  const lastGroup = groups.at(-1);
  const sharedSphere =
    lastGroup && SPHERE_NAMES.has(normalizeText(lastGroup))
      ? ` (${lastGroup})`
      : "";
  const ownGroups = sharedSphere ? groups.slice(0, -1) : groups;
  const ownSuffix = ownGroups.map((g) => ` (${g})`).join("");

  return parts.map((p, idx) => ({
    text: `${p.text}${idx === parts.length - 1 ? ownSuffix : ""}${sharedSphere}`,
    isChoice,
  }));
}

function listedNames(list, docWords = "") {
  return splitTopLevelCommas(list)
    .flatMap((clause) =>
      expandClause(clause, (name) => docWords.includes(` ${name} `)),
    )
    .map(({ text }) =>
      canonicalTraditionName(stripAllParens(text).replace(/\bx\d+\b/gi, "")),
    )
    .filter((name) => Boolean(name) && name !== "none");
}

/** The phrases of one source line that the record must hold. */
function requiredPhrases(line, docWords = "") {
  if (STRUCTURED_LINE_RE.test(line)) return [];
  const listMatch = line.match(LIST_LINE_RE);
  const list = listMatch?.[1] ?? listMatch?.[2];
  if (list) return listedNames(list, docWords);
  return BULLET_LINE_RE.test(line) ? [normalizeText(line)] : [];
}

/** True when the record names every part listed in the source block. */
export function holdsTradition(blockText, doc) {
  const phrases = String(blockText)
    .split("\n")
    .flatMap((line) => requiredPhrases(line, doc.words));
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

// ─── Strict structured tradition validation ───────────────────────────────────

function normalizeSpTokens(text) {
  const cleaned = String(text)
    .replace(/\bone and a half\b/gi, "1 5")
    .replace(/\b(\d+)\.(\d+)\b/g, "$1 $2");
  return tokenizeRules(cleaned).map((tok) => WORD_TO_DIGIT.get(tok) ?? tok);
}

function parseGroupSegments(grp, state) {
  const segments = grp
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    const reqMatch = seg.match(/^requires\s+(.+)$/i);
    if (reqMatch) {
      const reqNorm = normalizeText(reqMatch[1]);
      if (SPHERE_NAMES.has(reqNorm) && !state.sphere) {
        state.sphere = reqNorm;
        continue;
      }
    }
    const segNorm = normalizeText(seg);
    if (SPHERE_NAMES.has(segNorm) && !state.sphere) {
      state.sphere = segNorm;
      continue;
    }
    state.optionParts.push(seg);
  }
}

function parseEntryItem(rawText) {
  const { base, groups } = extractTrailingParens(rawText);
  const countMatch = base.match(/\bx(\d+)\b/i);
  let count = countMatch ? Number(countMatch[1]) : 1;
  const name = canonicalTraditionName(base.replace(/\bx\d+\b/gi, ""));
  const state = { sphere: null, optionParts: [] };
  for (const grp of groups) {
    if (/^\d+$/.test(grp.trim())) {
      count = Number(grp.trim());
      continue;
    }
    parseGroupSegments(grp, state);
  }
  return {
    name,
    count,
    sphere: state.sphere,
    optionText: state.optionParts.join(", "),
  };
}

function refMatchesName(ref, expectedName) {
  const idNorm = canonicalTraditionName(ref.id ?? "");
  const labelNorm = ref.label ? canonicalTraditionName(ref.label) : "";
  if (idNorm === expectedName || labelNorm === expectedName) return true;
  if (idNorm.replace(/ (?:technomancy|sop)$/, "") === expectedName) {
    return true;
  }
  if (
    expectedName === "skilled casting" &&
    idNorm.startsWith("skilled casting ")
  ) {
    return true;
  }
  return false;
}

function collectChoiceSelectionTokens(choiceSelections, idNorm) {
  if (!choiceSelections || typeof choiceSelections !== "object") return [];
  const prefix = `${idNorm.replace(/\s+/g, "-")}-`;
  const tokens = [];
  for (const [key, list] of Object.entries(choiceSelections)) {
    if (!key.startsWith(prefix) || !Array.isArray(list)) continue;
    for (const val of list) {
      tokens.push(...normalizeText(val).split(" "));
    }
  }
  return tokens;
}

function choiceSelectionCount(choiceSelections, optionSlug) {
  if (!choiceSelections || typeof choiceSelections !== "object") return 0;
  let count = 0;
  for (const list of Object.values(choiceSelections)) {
    for (const val of list ?? []) {
      if (val === optionSlug || val.startsWith(`${optionSlug}-`)) count++;
    }
  }
  return count;
}

function optionTokensMatch(item, ref, fm) {
  if (!item.optionText) return true;
  if (ref.id === "card-casting" && /\bx\d+\b/i.test(item.optionText)) {
    const parts = splitTopLevelCommas(item.optionText).map(parseEntryItem);
    return parts.every((sub) => {
      const slug = sub.name.replace(/\s+/g, "-");
      return choiceSelectionCount(fm.choiceSelections, slug) === sub.count;
    });
  }
  const have = new Set([
    ...normalizeText(ref.id ?? "").split(" "),
    ...normalizeText(ref.sphere ?? "").split(" "),
    ...normalizeText(ref.option ?? "").split(" "),
    ...collectChoiceSelectionTokens(fm.choiceSelections, item.name),
  ]);
  const need = normalizeText(item.optionText)
    .split(" ")
    .filter((tok) => tok && tok !== "or" && tok !== "and");
  return need.every((tok) => have.has(tok));
}

function verifyDrawbackItem(item, allRefs, fm, state) {
  const matches = allRefs.filter((ref) => refMatchesName(ref, item.name));
  if (matches.length === 0) {
    state.errors.push(`drawback:${item.name}`);
    return;
  }
  const hit = matches.find(
    (ref) =>
      (ref.count ?? 1) === item.count &&
      (!item.sphere ||
        (Boolean(ref.sphere) && normalizeText(ref.sphere) === item.sphere)) &&
      optionTokensMatch(item, ref, fm),
  );
  if (!hit) {
    if (item.count > 1 && matches.every((r) => (r.count ?? 1) !== item.count)) {
      state.missingNumbers.push(`meta:-${item.count}`);
    }
    state.errors.push(`drawback:${item.name}`);
  }
}

function verifyMagicType(rawValue, fm, state) {
  const want = normalizeText(rawValue);
  const actual = normalizeText(fm.magicType ?? "");
  if (actual === want) return;
  const notes = (fm.notes ?? []).map(normalizeText).join(" ");
  if (actual === "custom" && notes.includes(`magic type ${want}`)) return;
  state.errors.push(`magic-type:${want}`);
}

function camModeMatches(lower, mode, count) {
  if (/if higher/i.test(lower)) return mode === "highest";
  if (count > 1) return mode === "choose-one" || mode === "highest";
  return mode === "fixed";
}

function verifyCam(rawValue, fm, state) {
  const lower = rawValue.toLowerCase();
  const expected = ABILITY_WORDS.filter(([full]) => lower.includes(full)).map(
    ([, abbr]) => abbr,
  );
  if (expected.length === 0) return;
  const actual = Array.isArray(fm.cam?.abilities) ? fm.cam.abilities : [];
  const sameSet =
    expected.length === actual.length &&
    expected.every((ab) => actual.includes(ab));
  if (!sameSet || !camModeMatches(lower, fm.cam?.mode ?? "", expected.length)) {
    state.errors.push(`cam:${expected.join("/")}`);
  }
}

function verifyDrawbacks(rawList, fm, state) {
  const allRefs = [
    ...(Array.isArray(fm.drawbacks) ? fm.drawbacks : []),
    ...(Array.isArray(fm.sphereDrawbacks) ? fm.sphereDrawbacks : []),
  ];
  const refNames = new Set(
    allRefs.flatMap((r) =>
      [normalizeText(r.id ?? ""), r.label ? normalizeText(r.label) : ""].filter(
        Boolean,
      ),
    ),
  );
  const expanded = splitTopLevelCommas(rawList).flatMap((clause) =>
    expandClause(clause, (name) => refNames.has(name)),
  );
  for (const { text } of expanded) {
    const parsed = parseEntryItem(text);
    if (!parsed.name || parsed.name === "none") continue;
    verifyDrawbackItem(parsed, allRefs, fm, state);
  }
}

function choiceHasOption(choices, expectedName) {
  return choices.some(
    (c) =>
      c?.max === 1 &&
      (c.options ?? []).some(
        (opt) =>
          normalizeText(opt.id ?? "") === expectedName ||
          normalizeText(opt.label ?? "") === expectedName,
      ),
  );
}

function verifyBonusSpClause(clauses, fm, state) {
  const srcTokens = normalizeSpTokens(clauses.join(" "));
  const spNotes = (fm.notes ?? []).filter((n) => SP_CLAUSE_RE.test(n));
  const noteTokens = normalizeSpTokens(spNotes.join(" "));
  const diff = analyzeTokenDiff(srcTokens, noteTokens);
  for (const num of diff.changedNumbers)
    state.missingNumbers.push(`meta:${num}`);
  for (const neg of diff.changedNegations) state.errors.push(`sp-neg:${neg}`);
  const noteSet = new Set(noteTokens);
  const missing = srcTokens.filter((tok) => !noteSet.has(tok));
  if (
    missing.length > 0 ||
    diff.changedNumbers.length > 0 ||
    diff.changedNegations.length > 0
  ) {
    state.errors.push(`sp:${missing.slice(0, 4).join(" ") || "num"}`);
  }
}

function matchesDrawbackFeatBoon(parsed, ctx) {
  const optNorm = normalizeText(parsed.optionText);
  if (optNorm !== "drawback" && optNorm !== "drawback feat") return false;
  if (ctx.notesNorm.includes(parsed.name)) return true;
  return ctx.boons.some(
    (ref) =>
      ref.id === "drawback-feat" &&
      normalizeText(ref.option ?? "").includes(parsed.name),
  );
}

function verifyBoonItem({ text, isChoice }, ctx) {
  const parsed = parseEntryItem(text);
  if (parsed.name === "none") {
    if (ctx.boons.length > 0 || ctx.choices.length > 0) {
      ctx.state.errors.push("boons:expected-none");
    }
    return;
  }
  if (isChoice) {
    const ok =
      choiceHasOption(ctx.choices, parsed.name) ||
      ctx.notesNorm.includes(parsed.name);
    if (!ok) ctx.state.errors.push(`boon-choice:${parsed.name}`);
    return;
  }
  if (matchesDrawbackFeatBoon(parsed, ctx)) return;
  const hit = ctx.boons.find(
    (ref) =>
      refMatchesName(ref, parsed.name) &&
      optionTokensMatch(parsed, ref, ctx.fm),
  );
  if (!hit) ctx.state.errors.push(`boon:${parsed.name}`);
}

function verifyBoons(rawList, fm, state) {
  const boons = Array.isArray(fm.boons) ? fm.boons : [];
  const choices = (Array.isArray(fm.choices) ? fm.choices : []).filter(
    (c) => c.selector === "boon",
  );
  const boonNames = new Set(
    boons.map((b) => normalizeText(b.id ?? "")).filter(Boolean),
  );
  const ctx = {
    boons,
    choices,
    notesNorm: (fm.notes ?? []).map(normalizeText).join(" "),
    fm,
    state,
  };
  const spClauses = [];

  for (const clause of splitTopLevelCommas(rawList)) {
    if (SP_CLAUSE_RE.test(clause)) {
      spClauses.push(clause);
      continue;
    }
    const expanded = expandClause(clause, (name) => boonNames.has(name));
    for (const item of expanded) verifyBoonItem(item, ctx);
  }
  if (spClauses.length > 0) verifyBonusSpClause(spClauses, fm, state);
}

function verifyVariableBoons(rawText, fm, state) {
  const choices = (Array.isArray(fm.choices) ? fm.choices : []).filter(
    (c) => c.selector === "boon" && c.max === 1,
  );
  const match = rawText.match(/\beither\s+(?:the\s+)?(.+?)\s+boon\b/i);
  const listText = match ? match[1] : rawText;
  const parts = splitTopLevelConjunction(listText);
  for (const part of parts) {
    const name = normalizeText(part.text);
    if (!choiceHasOption(choices, name)) {
      state.errors.push(`var-boon:${name}`);
    }
  }
}

const SPHERE_DRAWBACK_NOTE_RE =
  /\bA caster with this tradition can select and gain up to (\d+) sphere[- ]specific drawbacks of their choice\.?/i;

function stripSphereDrawbackClause(rawText, fm, state) {
  const match = rawText.match(SPHERE_DRAWBACK_NOTE_RE);
  if (!match) return rawText;
  const sphereChoice = (fm.choices ?? []).find(
    (c) => c.selector === "sphere-drawback",
  );
  if (sphereChoice?.max !== Number(match[1])) {
    state.missingNumbers.push(`meta:-${match[1]}`);
    return rawText;
  }
  return rawText.replace(SPHERE_DRAWBACK_NOTE_RE, "").trim();
}

function verifyMovedNote(rawText, fm, state) {
  const remaining = stripSphereDrawbackClause(rawText, fm, state);
  if (!remaining) return;
  const srcTokens = normalizeSpTokens(remaining);
  const noteTokens = normalizeSpTokens((fm.notes ?? []).join(" "));
  const diff = analyzeTokenDiff(srcTokens, noteTokens);
  for (const num of diff.changedNumbers)
    state.missingNumbers.push(`meta:${num}`);
  for (const neg of diff.changedNegations) state.errors.push(`note:${neg}`);
  if (diff.recall < 0.95) {
    state.errors.push(`note:${diff.missingSamples[0] ?? "drift"}`);
  }
}

const TRADITION_LINE_HANDLERS = [
  [MAGIC_TYPE_LINE_RE, verifyMagicType, () => true],
  [CAM_LINE_RE, verifyCam, () => true],
  [DRAWBACK_LINE_RE, verifyDrawbacks, () => true],
  [BOON_LINE_RE, verifyBoons, () => true],
  [
    NOTE_LINE_RE,
    verifyMovedNote,
    (fm, flags) => !flags.bodyHasNote && Boolean(fm.notes?.length),
  ],
  [
    VAR_BOON_LINE_RE,
    verifyVariableBoons,
    (fm, flags) => !flags.bodyHasVarBoon && Boolean(fm.choices?.length),
  ],
];

function classifyTraditionLine(line, fm, flags, state) {
  for (const [re, handler, enabled] of TRADITION_LINE_HANDLERS) {
    if (!enabled(fm, flags)) continue;
    const match = line.match(re);
    if (!match) continue;
    state.usedStructured = true;
    handler(match[1] ?? match[2], fm, state);
    return true;
  }
  return false;
}

/**
 * Validate structured tradition lines against YAML frontmatter (`cam`, `magicType`,
 * `drawbacks`, `sphereDrawbacks`, `boons`, `choices`, `notes`) and return the
 * remaining prose lines that must still match the Markdown body.
 */
export function checkStructuredTradition(blockText, fm, entryBody) {
  const state = { errors: [], missingNumbers: [], usedStructured: false };
  const proseLines = [];
  const flags = {
    bodyHasNote: /^\s*\*\*Note:\*\*/im.test(entryBody),
    bodyHasVarBoon: /^\s*\*\*Variable Boons?:\*\*/im.test(entryBody),
  };

  for (const line of String(blockText ?? "").split(/\r?\n/)) {
    if (!classifyTraditionLine(line, fm, flags, state)) {
      proseLines.push(line);
    }
  }

  return {
    ok: state.errors.length === 0 && state.missingNumbers.length === 0,
    usedStructured: state.usedStructured,
    proseText: proseLines.join("\n"),
    missingNumbers: state.missingNumbers,
    missingSamples: state.errors.slice(0, 3),
  };
}
