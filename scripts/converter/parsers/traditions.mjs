/**
 * Unified zero-config Wikidot -> Markdown parser for Traditions pages:
 *   - Casting Traditions (`casting-traditions`, `casting-traditions-2`, `old-casting-traditions`)
 *   - Martial Traditions (`martial-traditions`)
 *   - Trade/Skill Traditions (`trade-traditions`)
 *   - Unified, Divine, Tinker Traditions & Oaths
 */
import {
  buildArticleFromRaw,
  collectSubtreeLines,
  extractLeadingSourceLine,
  parseHeadingMetadata,
  resolveEditionField,
  resolveEntryBook,
  runSegmentedPageParser,
} from "../core/entryParserUtils.mjs";
import {
  convertWikidotToMarkdown,
  normalizeQuotes,
  slugifyId,
  splitHeadingTree,
  stripWikidotColor,
} from "../core/markup.mjs";
import { parseFeatBlock } from "./feats.mjs";

const CASTING_TRADITIONS_SLUGS = new Set([
  "casting-traditions",
  "casting-traditions-2",
  "old-casting-traditions",
]);

const ABILITY_ALIASES = new Map([
  ["str", "str"],
  ["strength", "str"],
  ["dex", "dex"],
  ["dexterity", "dex"],
  ["con", "con"],
  ["constitution", "con"],
  ["int", "int"],
  ["intelligence", "int"],
  ["wis", "wis"],
  ["wisdom", "wis"],
  ["cha", "cha"],
  ["charisma", "cha"],
]);

const MAGIC_TYPES = new Set([
  "arcane",
  "divine",
  "psychic",
  "custom",
  "other",
  "none",
]);

const DRAWBACK_REF_ALIASES = new Map([
  ["addictive-magic", "addictive-casting"],
  ["skillful-casting", "skilled-casting"],
  ["painful-casting", "painful-magic"],
  ["variant-wild-magic", "wild-magic-variant"],
  ["focused-casting", "focus-casting"],
  ["prepared-casting", "prepared-caster"],
  ["magic-signs", "magical-signs"],
  ["personal-magic", "personal-magics"],
  ["obvious-enhancement", "obvious-enhancements"],
  ["delinquent-enhancement", "delinquent-enhancements"],
  ["rigorous-concentrating", "rigorous-concentration"],
  ["focus", "focus-casting"],
]);

const BOON_REF_ALIASES = new Map([["fortified-magic", "fortified-casting"]]);

const VALID_SPHERES = new Set([
  "alteration",
  "blood",
  "conjuration",
  "creation",
  "dark",
  "death",
  "destruction",
  "divination",
  "enhancement",
  "fallen-fey",
  "fate",
  "illusion",
  "life",
  "light",
  "mana",
  "mind",
  "nature",
  "protection",
  "technomancy",
  "telekinesis",
  "time",
  "universal",
  "veilweaving",
  "war",
  "warp",
  "weather",
]);

const CARD_CASTING_CORE_OPTIONS = new Set([
  "cooldown",
  "mana-pool",
  "mana-graveyard",
]);

const INCOMPATIBLE_SENTENCE_PATTERNS = [
  /if you (?:also )?(?:took|have|possess) (?:the )?([^.;,]+?) drawbacks?\b/i,
  /such as (?:the )?([^.;,]+?) drawbacks?\b/i,
  /possess both (?:this(?: drawback)?|the [^.;,]+?) and (?:the )?([^.;,]+?) (?:general )?drawbacks?\b/i,
  /gain both (?:the )?[^.;,]+? and (?:the )?([^.;,]+?) drawbacks?\b/i,
  /may not take (?:the )?([^.;,]+?) drawback if you take\b/i,
];

const DELIMITER_DELTA = { "(": 1, ")": -1, "[": 1, "]": -1 };

function normalizeBodyAddenda(rawLines) {
  return rawLines
    .join("\n")
    .replace(/^\s*\/\/Addendum\/\/(?:\s*\[[^\]]+\])?\s*$/gim, "**Addendum**")
    .replace(/^\^\^(\*\*Wiki Note:\*\*)\^\^\s*/gm, "$1 ")
    .trim();
}

function splitTopLevelCommas(text) {
  const parts = [];
  let current = "";
  let depth = 0;
  for (const ch of text) {
    depth = Math.max(0, depth + (DELIMITER_DELTA[ch] ?? 0));
    if (depth === 0 && (ch === "," || ch === ";")) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function splitTopLevelConjunction(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    depth = Math.max(0, depth + (DELIMITER_DELTA[text[i]] ?? 0));
    if (depth !== 0) continue;
    const m = text.slice(i).match(/^\s+(and|or)\s+/i);
    if (!m) continue;
    const piece = text.slice(start, i).trim();
    if (piece) parts.push({ text: piece, conj: m[1].toLowerCase() });
    i += m[0].length - 1;
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail) parts.push({ text: tail, conj: null });
  return parts;
}

function findMatchingOpenParen(text) {
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ")") depth++;
    else if (text[i] === "(") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractTrailingParens(raw) {
  let text = String(raw ?? "")
    .trim()
    .replace(/\.$/, "")
    .trim();
  const groups = [];
  while (text.endsWith(")")) {
    const openIdx = findMatchingOpenParen(text);
    if (openIdx === -1) break;
    groups.unshift(text.slice(openIdx + 1, -1).trim());
    text = text.slice(0, openIdx).trim();
  }
  return { base: text, groups };
}

function detectCamModeAndRemainder(cleaned) {
  if (
    /\bif higher\b/i.test(cleaned) ||
    /^highest(?:\s+of)?\s*:/i.test(cleaned)
  ) {
    return {
      mode: "highest",
      remainder: cleaned
        .replace(/^highest(?:\s+of)?\s*:/i, "")
        .replace(/\bif higher\b/gi, "")
        .trim(),
    };
  }
  if (/^fixed\s*:/i.test(cleaned)) {
    return {
      mode: "fixed",
      remainder: cleaned.replace(/^fixed\s*:/i, "").trim(),
    };
  }
  return {
    mode: "choose-one",
    remainder: cleaned.replace(/^choose(?:\s+one)?\s*:/i, "").trim(),
  };
}

function collectCamAbilities(remainder) {
  const abilities = [];
  for (const tok of remainder.split(/[\s,/()]+/).filter(Boolean)) {
    const ab = ABILITY_ALIASES.get(tok.toLowerCase());
    if (ab && !abilities.includes(ab)) abilities.push(ab);
  }
  return abilities;
}

function parseTraditionCam(rawValue) {
  const cleaned = normalizeQuotes(String(rawValue ?? ""))
    .replace(/\([^)]*see below[^)]*\)/gi, (m) =>
      m.replace(/,?\s*see below/gi, ""),
    )
    .replace(/[.]+$/, "")
    .trim();
  if (!cleaned || /^(?:any|varies|see text)$/i.test(cleaned)) {
    return { mode: "choose-one", abilities: ["int", "wis", "cha"] };
  }
  const { mode: initialMode, remainder } = detectCamModeAndRemainder(cleaned);
  const abilities = collectCamAbilities(remainder);
  if (abilities.length === 0) {
    return { mode: "choose-one", abilities: ["int", "wis", "cha"] };
  }
  const mode =
    abilities.length === 1 && !/^choose/i.test(cleaned) ? "fixed" : initialMode;
  return { mode, abilities };
}

function normalizeDrawbackAlias(rawName) {
  const cleaned = normalizeQuotes(rawName)
    .replace(/\b(?:general|sphere-specific)?\s*drawbacks?\b.*$/i, "")
    .replace(/^the\s+/i, "")
    .trim();
  const id = slugifyId(cleaned);
  return DRAWBACK_REF_ALIASES.get(id) ?? id;
}

function splitIncompatNames(fragment) {
  return fragment
    .split(/\s*,\s*|\s+or\s+|\s+and\s+/i)
    .map((p) => p.replace(/^the\s+/i, "").trim())
    .filter(
      (p) =>
        p.length > 0 &&
        !/^(?:any|other|this)\b/i.test(p) &&
        !/\([^)]+\)/.test(p),
    );
}

function pushSentenceIncompatibles(sentence, selfId, found) {
  if (!/\b(?:can ?not|may not)\b/i.test(sentence)) return;
  if (/choose .* as your lost ability|if you have selected /i.test(sentence)) {
    return;
  }
  for (const re of INCOMPATIBLE_SENTENCE_PATTERNS) {
    const m = sentence.match(re);
    if (!m) continue;
    for (const candidate of splitIncompatNames(m[1])) {
      const id = normalizeDrawbackAlias(candidate);
      if (id && id !== selfId) found.push(id);
    }
  }
}

function extractDrawbackIncompatibles(body, selfId) {
  const found = [];
  const explicit = body.match(/^\*\*Incompatible:?\*\*:?\s*(.+)$/im);
  if (explicit) {
    for (const part of splitIncompatNames(explicit[1])) {
      const id = normalizeDrawbackAlias(part);
      if (id && id !== selfId) found.push(id);
    }
  }
  for (const sentence of body.split(/(?<=[.!?])\s+|\n+/)) {
    pushSentenceIncompatibles(sentence, selfId, found);
  }
  const unique = [...new Set(found)];
  return unique.length > 0 ? unique : undefined;
}

function extractRequiresPredicate(body) {
  const match = body.match(
    /\bmust (?:already )?possess the ([^.;]+?) (drawback|boon) to select this\b/i,
  );
  if (!match) return undefined;
  const kind = match[2].toLowerCase();
  const rawId = slugifyId(match[1].trim());
  const id =
    kind === "drawback"
      ? (DRAWBACK_REF_ALIASES.get(rawId) ?? rawId)
      : (BOON_REF_ALIASES.get(rawId) ?? rawId);
  return { [kind]: id };
}

function extractRepeatMetadata(body, type) {
  if (type === "drawback") {
    if (
      /\byou may (?:select|take) this drawback (?:twice|a second time)\b/i.test(
        body,
      )
    ) {
      return { max: 2 };
    }
    if (/\btake this drawback multiple times\b/i.test(body)) {
      return { max: 3 };
    }
  }
  if (
    type === "boon" &&
    /\bthis boon may be taken multiple times\b/i.test(body)
  ) {
    return { min: 1 };
  }
  return undefined;
}

function extractDrawbackGrants(body, kind) {
  const grants = [];
  const featLine = body.match(/^\*\*Feat:?\*\*:?\s*(.+)$/im);
  if (featLine && !/^any\b/i.test(featLine[1].trim())) {
    grants.push({ id: slugifyId(featLine[1]), kind: "feat" });
  }
  const talentMatch = body.match(
    /\bgain the ([^.;()]+?) talent as (?:your|the) bonus talent\b/i,
  );
  if (talentMatch) {
    grants.push({ id: slugifyId(talentMatch[1]), kind: "talent" });
  }
  if (kind === "dual-sphere" && grants.length === 0) {
    const featGrant = body.match(
      /\bgain (?:the )?([A-Z][A-Za-z' -]+?) feat as (?:your|a) bonus feat\b/,
    );
    if (featGrant) {
      grants.push({ id: slugifyId(featGrant[1]), kind: "feat" });
    }
  }
  return grants.length > 0 ? grants : undefined;
}

function extractAssociatedSpheres(body) {
  const match = body.match(/^\*\*Associated Spheres?:?\*\*:?\s*(.+)$/im);
  if (!match) return undefined;
  const spheres = [];
  for (const piece of match[1].split(/[,;]|\band\b/i)) {
    const id = slugifyId(piece.replace(/\bspheres?\b/i, ""));
    if (VALID_SPHERES.has(id) && !spheres.includes(id)) spheres.push(id);
  }
  return spheres.length > 0 ? spheres : undefined;
}

function extractBoonRules(body) {
  const match = body.match(
    /use your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) as your casting ability modifier if it is higher/i,
  );
  if (!match) return undefined;
  const ability = ABILITY_ALIASES.get(match[1].toLowerCase());
  return ability
    ? [{ op: "allow-cam", ability, mode: "if-higher-than-base" }]
    : undefined;
}

function classifyQualifierPart(part, state) {
  const req = part.match(/^requires\s+(.+)$/i);
  const candidate = slugifyId(req ? req[1] : part);
  if (VALID_SPHERES.has(candidate) && !state.sphere) {
    state.sphere = candidate;
  } else {
    state.remaining.push(part);
  }
}

function parseGroupQualifiers(groups) {
  const state = { count: 1, sphere: undefined, options: [] };
  for (const grp of groups) {
    if (/^\d+$/.test(grp)) {
      state.count = Number.parseInt(grp, 10);
      continue;
    }
    const local = { sphere: state.sphere, remaining: [] };
    for (const part of grp
      .split(/[;,]/)
      .map((p) => p.trim())
      .filter(Boolean)) {
      classifyQualifierPart(part, local);
    }
    state.sphere = local.sphere;
    if (local.remaining.length > 0) {
      state.options.push(local.remaining.join(", "));
    }
  }
  return {
    count: state.count,
    sphere: state.sphere,
    option: state.options.join(", ") || undefined,
  };
}

function parseDrawbackBase(stripped) {
  const { base: baseRaw, groups } = extractTrailingParens(stripped);
  const countMatch = baseRaw.match(/\bx(\d+)\b/i);
  const baseCount = countMatch ? Number.parseInt(countMatch[1], 10) : 1;
  const baseName = baseRaw.replace(/\bx\d+\b/gi, "").trim();
  return { baseName, baseCount, groups };
}

function parseDrawbackToken(rawToken) {
  const stripped = normalizeQuotes(rawToken)
    .replace(/\^\^\d+\^\^/g, "")
    .trim();
  if (!stripped || /^none\.?$/i.test(stripped)) return null;

  const { baseName, baseCount, groups } = parseDrawbackBase(stripped);
  if (/^other\s+drawbacks\b/i.test(baseName)) return null;

  const rawId = slugifyId(baseName);
  const id = normalizeDrawbackAlias(baseName);
  const qual = parseGroupQualifiers(groups);
  const count = qual.count > 1 ? qual.count : baseCount;

  return {
    id,
    ...(rawId !== id ? { label: baseName } : {}),
    ...(qual.sphere ? { sphere: qual.sphere } : {}),
    ...(count > 1 ? { count } : {}),
    ...(qual.option ? { option: qual.option } : {}),
  };
}

function expandDrawbackClause(clause) {
  const { base, groups } = extractTrailingParens(clause);
  const conjParts = splitTopLevelConjunction(base);
  if (conjParts.length <= 1) return [clause];
  const lastGroup = groups.at(-1);
  const sharedSphere =
    lastGroup && VALID_SPHERES.has(slugifyId(lastGroup))
      ? ` (${lastGroup})`
      : "";
  const ownGroups = sharedSphere ? groups.slice(0, -1) : groups;
  const ownSuffix = ownGroups.map((g) => ` (${g})`).join("");
  return conjParts.map(
    (p, idx) =>
      `${p.text}${idx === conjParts.length - 1 ? ownSuffix : ""}${sharedSphere}`,
  );
}

function resolveCardGroupKey(optId) {
  if (CARD_CASTING_CORE_OPTIONS.has(optId)) return "card-casting-core";
  if (optId === "colored-mana") return "card-casting-colored-mana";
  return "card-casting-secondary";
}

function pushCardOptionRepeats(optRaw, choiceSelections) {
  const countMatch = optRaw.match(/\bx(\d+)\b/i);
  const repeatCount = countMatch ? Number.parseInt(countMatch[1], 10) : 1;
  const optId = slugifyId(optRaw.replace(/\bx\d+\b/gi, ""));
  if (!optId) return;
  const groupKey = resolveCardGroupKey(optId);
  choiceSelections[groupKey] ??= [];
  for (let n = 1; n <= repeatCount; n++) {
    const val = n === 1 ? optId : `${optId}-${n}`;
    if (!choiceSelections[groupKey].includes(val)) {
      choiceSelections[groupKey].push(val);
    }
  }
}

function recordCardCastingSelections(ref, choiceSelections) {
  if (ref.id !== "card-casting" || !ref.option) return;
  for (const optRaw of ref.option.split(",")) {
    pushCardOptionRepeats(optRaw, choiceSelections);
  }
  delete ref.option;
}

function parseTraditionDrawbacksList(rawList, state) {
  if (!rawList || /^none\.?$/i.test(rawList.trim())) return;
  for (const clause of splitTopLevelCommas(rawList)) {
    for (const expanded of expandDrawbackClause(clause)) {
      const ref = parseDrawbackToken(expanded);
      if (!ref?.id) continue;
      recordCardCastingSelections(ref, state.choiceSelections);
      if (ref.sphere) state.sphereDrawbacks.push(ref);
      else state.drawbacks.push(ref);
    }
  }
}

function parseBoonToken(rawToken) {
  const stripped = normalizeQuotes(rawToken)
    .replace(/\^\^\d+\^\^/g, "")
    .trim();
  if (!stripped || /^none\.?$/i.test(stripped)) return null;
  const { base, groups } = extractTrailingParens(stripped);
  if (groups.some((g) => g.toLowerCase() === "drawback")) {
    return { isDrawbackFeat: true, name: base };
  }
  const rawId = slugifyId(base);
  const id = BOON_REF_ALIASES.get(rawId) ?? rawId;
  const label = rawId !== id ? base : undefined;
  const option = groups.length > 0 ? groups.join(", ") : undefined;
  return {
    id,
    ...(label ? { label } : {}),
    ...(option ? { option } : {}),
  };
}

function buildBoonChoice(tradId, tradName, conjParts) {
  return {
    id: `${tradId}-boon`,
    label: `${tradName} boon`,
    selector: "boon",
    min: 1,
    max: 1,
    options: conjParts.map((p) => {
      const parsed = parseBoonToken(p.text);
      const id = parsed?.id ?? slugifyId(p.text);
      return {
        id,
        label: p.text.replace(/\.$/, ""),
        grants: [{ id, kind: "boon" }],
      };
    }),
  };
}

function pushParsedBoonParts(conjParts, state) {
  for (const part of conjParts) {
    const tok = parseBoonToken(part.text);
    if (!tok) continue;
    if (tok.isDrawbackFeat) state.drawbackFeats.push(tok.name);
    else state.boons.push(tok);
  }
}

function parseTraditionBoonsList(rawList, tradId, tradName, state) {
  if (!rawList || /^none\.?$/i.test(rawList.trim())) return;
  for (const clause of splitTopLevelCommas(rawList)) {
    if (/\+\s*\d+|spell point/i.test(clause)) {
      state.notes.push(clause.replace(/\.$/, ""));
      continue;
    }
    const conjParts = splitTopLevelConjunction(clause);
    if (conjParts.length > 1 && conjParts.some((p) => p.conj === "or")) {
      state.choices.push(buildBoonChoice(tradId, tradName, conjParts));
    } else {
      pushParsedBoonParts(conjParts, state);
    }
  }
}

function matchStructuredTraditionLine(trimmed) {
  const plain = trimmed.replace(/^\*\s+/, "");
  const patterns = [
    ["magicType", /^\*\*Magic Type:?\*\*:?\s*(.+)$/i],
    ["cam", /^\*\*Casting Ability Modifier:?\*\*:?\s*(.+)$/i],
    ["drawbacks", /^\*\*(?:Sphere )?Drawbacks?:?\*\*:?\s*(.+)$/i],
    ["boons", /^\*\*Boons?:?\*\*:?\s*(.+)$/i],
  ];
  for (const [field, re] of patterns) {
    const m = plain.match(re);
    if (m) return { field, value: m[1].trim() };
  }
  return null;
}

function prepareCastingEntryBase(
  node,
  allowedParens,
  context,
  bodyLinesOverride,
) {
  const headingMeta = parseHeadingMetadata(node.rawTitle, {
    allowedParens: allowedParens ?? new Set(),
  });
  const rawLines = collectSubtreeLines(node, false);
  const routed = resolveEntryBook({
    citationBrackets: headingMeta.citationBrackets,
    sourceLine: extractLeadingSourceLine(rawLines),
    defaultBook: context.defaultBook,
    lexicon: context.lexicon,
    slug: context.slug,
    entryName: headingMeta.name,
  });
  if (routed.quarantine) return { quarantine: routed.quarantine };

  const proseSource = bodyLinesOverride
    ? normalizeBodyAddenda(bodyLinesOverride(rawLines, headingMeta))
    : normalizeBodyAddenda(rawLines);
  const body = proseSource
    ? convertWikidotToMarkdown(proseSource, {
        linkResolver: context.linkResolver,
      })
    : "";
  const editionField = resolveEditionField(
    context.edition,
    "power",
    routed.bookSlug,
    context.lexicon,
  );
  return {
    quarantine: null,
    headingMeta,
    bookSlug: routed.bookSlug,
    editionField,
    sourceBlock: proseSource,
    body,
  };
}

function applyTraditionField(hit, headingMeta, state) {
  if (hit.field === "magicType") {
    const mt = hit.value.replace(/\.$/, "").trim().toLowerCase();
    state.magicType = MAGIC_TYPES.has(mt) ? mt : "custom";
  } else if (hit.field === "cam") {
    state.cam = parseTraditionCam(hit.value);
  } else if (hit.field === "drawbacks") {
    parseTraditionDrawbacksList(hit.value, state);
  } else if (hit.field === "boons") {
    parseTraditionBoonsList(hit.value, headingMeta.id, headingMeta.name, state);
  }
}

function extractTraditionState(rawLines, headingMeta, traditionKind) {
  const state = {
    magicType: headingMeta.parenTokens[0]?.toLowerCase() ?? undefined,
    cam: { mode: "choose-one", abilities: ["int", "wis", "cha"] },
    drawbacks: [],
    sphereDrawbacks: [],
    boons: [],
    choices: [],
    choiceSelections: {},
    notes: [],
    drawbackFeats: [],
    proseLines: [],
  };
  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    const hit = matchStructuredTraditionLine(trimmed);
    if (hit) {
      applyTraditionField(hit, headingMeta, state);
      continue;
    }
    const noteMatch = trimmed.match(/^\*\*Note:\*\*\s*(.+)$/i);
    if (noteMatch) state.notes.push(normalizeQuotes(noteMatch[1]).trim());
    state.proseLines.push(rawLine);
  }
  if (state.drawbackFeats.length > 0) {
    const list = state.drawbackFeats.join(", ");
    state.notes.push(`Boons (Drawback Feats): ${list}`);
    state.proseLines.push("", `**Boons (Drawback Feats):** ${list}`);
  }
  if (traditionKind === "card" && !state.magicType) state.magicType = "custom";
  return state;
}

function buildTraditionEntry(node, traditionKind, context) {
  let state = null;
  const base = prepareCastingEntryBase(
    node,
    MAGIC_TYPES,
    context,
    (rawLines, headingMeta) => {
      state = extractTraditionState(rawLines, headingMeta, traditionKind);
      return state.proseLines;
    },
  );
  if (base.quarantine || !state)
    return { item: null, quarantine: base.quarantine };

  const hasSelections = Object.keys(state.choiceSelections).length > 0;
  return {
    item: {
      relPath: `${base.bookSlug}/power/casting-traditions/traditions/${traditionKind}/${base.headingMeta.id}.md`,
      frontmatter: {
        id: base.headingMeta.id,
        name: base.headingMeta.name,
        ...(base.editionField ? { edition: base.editionField } : {}),
        ...(state.magicType ? { magicType: state.magicType } : {}),
        cam: state.cam,
        drawbacks: state.drawbacks,
        sphereDrawbacks: state.sphereDrawbacks,
        boons: state.boons,
        ...(state.choices.length > 0 ? { choices: state.choices } : {}),
        ...(hasSelections ? { choiceSelections: state.choiceSelections } : {}),
        ...(state.notes.length > 0 ? { notes: state.notes } : {}),
        tags: [],
      },
      body: base.body,
      ...(base.sourceBlock ? { sourceBlock: base.sourceBlock } : {}),
      allowEmptyBody: true,
    },
    quarantine: null,
  };
}

function resolveDrawbackSubDir(drawbackKind, sphere) {
  if (drawbackKind === "sphere") return `spheres/${sphere}`;
  return drawbackKind === "dual-sphere" ? "dual-spheres" : "general";
}

function extractDrawbackFields(body, drawbackKind, selfId) {
  const drawbackValue =
    /\bthis(?: drawback)? counts as (?:2|two) drawbacks\b/i.test(body) ? 2 : 1;
  const repeat = extractRepeatMetadata(body, "drawback");
  const requires = extractRequiresPredicate(body);
  const incompatible = extractDrawbackIncompatibles(body, selfId);
  const grants = extractDrawbackGrants(body, drawbackKind);
  const spheres =
    drawbackKind === "dual-sphere" ? extractAssociatedSpheres(body) : undefined;
  return {
    ...(drawbackValue > 1 ? { drawbackValue } : {}),
    ...(spheres ? { spheres } : {}),
    ...(grants ? { grants } : {}),
    ...(repeat ? { repeat } : {}),
    ...(requires ? { requires } : {}),
    ...(incompatible ? { incompatible } : {}),
  };
}

function buildDrawbackEntry(node, drawbackKind, sphere, context) {
  const base = prepareCastingEntryBase(node, null, context, null);
  if (base.quarantine) return { item: null, quarantine: base.quarantine };

  const subDir = resolveDrawbackSubDir(drawbackKind, sphere);
  return {
    item: {
      relPath: `${base.bookSlug}/power/casting-traditions/drawbacks/${subDir}/${base.headingMeta.id}.md`,
      frontmatter: {
        id: base.headingMeta.id,
        name: base.headingMeta.name,
        ...(base.editionField ? { edition: base.editionField } : {}),
        ...extractDrawbackFields(base.body, drawbackKind, base.headingMeta.id),
        tags: [],
      },
      body: base.body,
      sourceBlock: base.sourceBlock,
    },
    quarantine: null,
  };
}

function extractBoonFields(body, selfId) {
  const isTwo =
    !/\binstead costs (?:4|four) drawbacks\b/i.test(body) &&
    /\b(?:costs|counts as) (?:2|two) boons?\b|\bcosts (?:4|four) drawbacks\b/i.test(
      body,
    );
  const repeat = extractRepeatMetadata(body, "boon");
  const requires = extractRequiresPredicate(body);
  const incompatible = extractDrawbackIncompatibles(body, selfId);
  const rules = extractBoonRules(body);
  return {
    ...(isTwo ? { boonCost: 2 } : {}),
    ...(repeat ? { repeat } : {}),
    ...(requires ? { requires } : {}),
    ...(incompatible ? { incompatible } : {}),
    ...(rules ? { rules } : {}),
  };
}

function buildBoonEntry(node, context) {
  const base = prepareCastingEntryBase(node, null, context, null);
  if (base.quarantine) return { item: null, quarantine: base.quarantine };

  return {
    item: {
      relPath: `${base.bookSlug}/power/casting-traditions/boons/${base.headingMeta.id}.md`,
      frontmatter: {
        id: base.headingMeta.id,
        name: base.headingMeta.name,
        ...(base.editionField ? { edition: base.editionField } : {}),
        ...extractBoonFields(base.body, base.headingMeta.id),
        tags: [],
      },
      body: base.body,
      sourceBlock: base.sourceBlock,
    },
    quarantine: null,
  };
}

function cleanSectionTitle(rawTitle) {
  return normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/\[\[\[([^\]|]+\|)?([^\]]+)\]\]\]/g, "$2")
    .replace(/\[[^\]]+\]/g, "")
    .trim();
}

function sectionDefaultBook(node, parentBook, context) {
  const meta = parseHeadingMetadata(node.rawTitle);
  const sourceLine = extractLeadingSourceLine(node.lines);
  if (meta.citationBrackets.length === 0 && !sourceLine) return parentBook;
  const routed = resolveEntryBook({
    citationBrackets: meta.citationBrackets,
    sourceLine,
    defaultBook: parentBook,
    lexicon: context.lexicon,
    slug: context.slug,
    entryName: meta.name,
  });
  return routed.bookSlug ?? parentBook;
}

function pushParsedResult(res, state) {
  if (res.quarantine) state.quarantined.push(res.quarantine);
  else if (res.item) state.items.push(res.item);
}

function collectSphereDrawbacks(sphereNode, sectionBook, context, state) {
  const sphereId = slugifyId(cleanSectionTitle(sphereNode.rawTitle));
  const localBook = sectionDefaultBook(sphereNode, sectionBook, context);
  const childCtx = { ...context, defaultBook: localBook };
  for (const child of sphereNode.children ?? []) {
    if (child.level === 4) {
      pushParsedResult(
        buildDrawbackEntry(child, "sphere", sphereId, childCtx),
        state,
      );
    }
  }
}

function collectDirectOrGroupedDrawbacks(l2Node, kind, context, state) {
  const kept = [];
  if (l2Node.lines.some((l) => l.trim())) {
    kept.push(
      `${"+".repeat(l2Node.level)} ${l2Node.rawTitle}`,
      ...l2Node.lines,
    );
  }
  for (const child of l2Node.children ?? []) {
    if (child.level === 4) {
      pushParsedResult(buildDrawbackEntry(child, kind, null, context), state);
    } else {
      kept.push(...collectSubtreeLines(child, true));
    }
  }
  return kept;
}

function collectDrawbacksL1(l1Node, context, state) {
  const kept = [];
  for (const l2 of l1Node.children ?? []) {
    const title = cleanSectionTitle(l2.rawTitle).toLowerCase();
    if (
      title === "general drawbacks" ||
      title === "list of general drawbacks"
    ) {
      kept.push(
        ...collectDirectOrGroupedDrawbacks(l2, "general", context, state),
      );
    } else if (title === "sphere-specific drawbacks") {
      if (l2.lines.some((l) => l.trim())) {
        kept.push(`${"+".repeat(l2.level)} ${l2.rawTitle}`, ...l2.lines);
      }
      for (const sphereNode of l2.children ?? []) {
        collectSphereDrawbacks(sphereNode, context.defaultBook, context, state);
      }
    } else {
      kept.push(...collectSubtreeLines(l2, true));
    }
  }
  return kept;
}

function collectTraditionsSection(node, traditionKind, context, state) {
  const kept = [];
  if (node.lines.some((l) => l.trim())) {
    kept.push(`${"+".repeat(node.level)} ${node.rawTitle}`, ...node.lines);
  }
  for (const child of node.children ?? []) {
    const title = cleanSectionTitle(child.rawTitle).toLowerCase();
    if (child.level === 2) {
      const nextKind = title.includes("card") ? "card" : traditionKind;
      kept.push(...collectTraditionsSection(child, nextKind, context, state));
    } else if (child.level >= 3) {
      pushParsedResult(
        buildTraditionEntry(child, traditionKind, context),
        state,
      );
    }
  }
  return kept;
}

const CASTING_SECTION_HANDLERS = new Map([
  ["drawbacks", (sec, ctx, state) => collectDrawbacksL1(sec, ctx, state)],
  [
    "dual sphere drawbacks",
    (sec, ctx, state) =>
      collectDirectOrGroupedDrawbacks(sec, "dual-sphere", ctx, state),
  ],
  [
    "boons",
    (sec, ctx, state) => {
      for (const child of sec.children ?? []) {
        if (child.level === 4)
          pushParsedResult(buildBoonEntry(child, ctx), state);
      }
      return [];
    },
  ],
  [
    "standard traditions",
    (sec, ctx, state) => collectTraditionsSection(sec, "standard", ctx, state),
  ],
  [
    "custom traditions",
    (sec, ctx, state) => collectTraditionsSection(sec, "custom", ctx, state),
  ],
  [
    "sample casting traditions",
    (sec, ctx, state) => collectTraditionsSection(sec, "custom", ctx, state),
  ],
]);

function collectCastingSection(sec, context, state) {
  const title = cleanSectionTitle(sec.rawTitle).toLowerCase();
  const secBook = sectionDefaultBook(sec, context.defaultBook, context);
  const secCtx = { ...context, defaultBook: secBook };
  const handler = CASTING_SECTION_HANDLERS.get(title);
  return handler ? handler(sec, secCtx, state) : collectSubtreeLines(sec, true);
}

function parseCastingTraditionsSegment(seg, context) {
  const tree = splitHeadingTree(seg.rawText);
  const state = { items: [], quarantined: [] };
  const keptLines = [...tree.lines];
  for (const child of tree.children ?? []) {
    keptLines.push(...collectCastingSection(child, context, state));
  }
  const article = buildArticleFromRaw(normalizeBodyAddenda(keptLines), context);
  if (article) state.items.push(article);
  return state;
}

function collectOathFeatsSection(child, context, state) {
  for (const featNode of child.children ?? []) {
    if (featNode.level < 3) continue;
    pushParsedResult(
      parseFeatBlock({
        node: featNode,
        slug: context.slug,
        baseCategory: "oath",
        sectionSphere: null,
        sectionCategory: "oath",
        systemDir: context.systemDir,
        edition: context.edition,
        defaultBook: context.defaultBook,
        lexicon: context.lexicon,
        linkResolver: context.linkResolver,
      }),
      state,
    );
  }
}

function parseArticleOrOathsSegment(seg, context) {
  const tree = splitHeadingTree(seg.rawText);
  const state = { items: [], quarantined: [] };
  const keptLines = [...tree.lines];
  for (const child of tree.children ?? []) {
    const title = cleanSectionTitle(child.rawTitle).toLowerCase();
    if (context.slug === "oaths" && title === "oath feats") {
      collectOathFeatsSection(child, context, state);
    } else {
      keptLines.push(...collectSubtreeLines(child, true));
    }
  }
  const article = buildArticleFromRaw(normalizeBodyAddenda(keptLines), context);
  if (article) state.items.push(article);
  return state;
}

/**
 * Parse a Wikidot Traditions or Oaths archive page into validated Markdown
 * entries (casting traditions, drawbacks, boons, oath feats, and/or rules articles).
 * @param {{ slug?: string, rawText?: string, classification?: { system?: string | null, edition?: string | null, defaultBook?: string | null } | null, lexicon?: ReturnType<typeof import("../core/lexicon.mjs").loadBookLexicon>, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} [input]
 * @returns {{ items: Array<{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, tags?: string[], [key: string]: unknown }, body: string, sourceBlock?: string, allowEmptyBody?: boolean }>, quarantined: Array<{ slug: string, name: string, reason: string }> }}
 */
export function parseTraditionsPage(input = {}) {
  return runSegmentedPageParser(input, (seg, baseContext) =>
    CASTING_TRADITIONS_SLUGS.has(baseContext.slug)
      ? parseCastingTraditionsSegment(seg, baseContext)
      : parseArticleOrOathsSegment(seg, baseContext),
  );
}
