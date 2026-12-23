/**
 * Zero-config Sphere & Talent Wikidot -> Markdown parser.
 *
 * Converts Power, Might, Guile, Original (`old-*`), Polished, and 3PP sphere
 * archive pages into sphere overviews, base/basic/advanced/legendary talents,
 * sphere-embedded feats/drawbacks/boons, and `wild-magic-<sphere>` articles.
 */
import {
  loadKnownTagIds,
  prepareParserInput,
  readExistingEntryFrontmatter,
  resolveEditionField,
  resolveExistingFeatIdentity,
  resolveTabBook,
  resolveUniqueExistingBook,
  scanExistingFeatCategories,
} from "../core/edition.mjs";
import {
  ABILITY_BRACKET_TAGS,
  extractDtrpgIds,
  resolveBookFromSource,
} from "../core/lexicon.mjs";
import {
  convertWikidotToMarkdown,
  extractEditionTabs,
  normalizeQuotes,
  slugifyId,
  stripWikidotColor,
} from "../core/markup.mjs";

const SYSTEM_BY_BOOK = new Map([
  ["ultimate-spheres-of-power", "power"],
  ["spheres-of-power", "power"],
  ["diamond-polished-spheres-dark-sphere", "power"],
  ["spheres-of-might", "might"],
  ["ultimate-engineering", "might"],
  ["inventors-handbook", "might"],
  ["generals-handbook", "might"],
  ["spheres-of-guile", "guile"],
  ["champions-of-the-spheres", "champions"],
]);

const KNOWN_MULTI_WORD_SPHERES = new Set([
  "body control",
  "dual wielding",
  "fallen fey",
  "open hand",
  "stellar echo",
]);

const NON_PARTNER_SPHERES = new Set([
  "combat",
  "magic",
  "skill",
  "another",
  "other",
  "any",
  "this",
  "chosen",
  "same",
  "second",
]);

const CROSS_CUTTING_TAGS = new Set([
  "utility",
  "approach",
  "plan",
  "mass",
  "instill",
  "strike",
  "range",
  "companion",
  "dual-sphere",
  "combat",
  "alternate-start",
  "utility-start",
  "package",
  "support",
]);

const PAREN_TAG_SYNONYMS = {
  "fey blessing": ["fey-blessing"],
  plantlife: ["plant"],
  manipulate: ["manipulation"],
  followers: ["follower"],
  "sensory: sight": ["sensory", "sight"],
  "sensory: sound": ["sensory", "sound"],
  "sensory: touch": ["sensory", "touch"],
  "sensory: magic": ["magic", "sensory"],
  "sensory: taste & smell": ["sensory", "taste-smell"],
  mind: [],
  electric: [],
};

const BOILERPLATE_PREAMBLE_RE =
  /^(?:Advanced talents are part of an optional rule|Legendary talents are presumed|Click the header above)/i;

const OVERVIEW_RULES_HEADING_RE =
  /(?:talent\s+types|key\s+terms|conflicting\s+effects|sphere-specific\s+tags|alternate\s+divinations?|companion\s+archetypes?|optional\s+rules|adaptation|gamemastering|gm\s+advice|traveling\s+through\s+faerie|setting\s+application|about\s+dreamscapes|skeletons?\s+and\s+zombies|animated\s+objects|tech\s+sphere\s+drones|technological\s+options|expanded\s+crafting|running\s+the\s+tech|variant\s+rule|toolbox|appendix|clarifications|improvised\s+weapon\s+damage|bend\s+space|creature\s+types)/i;

const NOTE_HEADING_RE =
  /^(?:note|rule\s+note|author['’]?s?\s+note|wiki\s+note|clarification|sidebar|table)\b/i;

const SKIP_STUB_HEADING_RE =
  /^(?:archetypes(?:\s+(?:specializing|utilizing)\b.*)?|[\w-]+-focused\s+archetypes)$|class\s+options$|^(?:incanter\s+sphere\s+specialization|prodigy\s+.*|new\s+martial\s+talents|casting\s+traditions|technomancy\s+talent-based\s+item\s+creation)/i;

const BASE_SUB_ABILITY_RE =
  /\((?:program|bearacteristic|curse|blot|darkness|meld|shadow|spirit)\)/i;

const NON_CONTENT_INTRO_RE =
  /^(?:\*\*(?:Wiki Note|Author['’]?s?\s+Note|Polished Spheres):|---|>\s*\*\*Author['’]?s?\s+Note)/i;

const SOURCE_LINE_RE = /^\s*(?:\^\^)?\s*(?:\*{1,2})?Source:\s*\S/i;

// ─── Identity, system, and tab preprocessing ────────────────────────────────

function deriveSphereIdentity(cleanSlug, rawTitle) {
  const isContinuation = /-(?:talents|legendary-talents|packages|2)$/i.test(
    cleanSlug,
  );
  const isMultiAdvanced = cleanSlug === "old-advanced-talents";
  const baseSlug = cleanSlug
    .replace(/^old-/, "")
    .replace(/^polished-/, "")
    .replace(/-(?:sphere|legendary-talents|talents|packages|2)$/i, "");
  const sphereId = slugifyId(baseSlug);
  const cleanedTitle = normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/^Old\s+/i, "")
    .replace(/^Polished\s+/i, "")
    .replace(/\s*\[[^\]]+\]/g, "")
    .replace(/\s+(?:Sphere|Legendary Talents|Talents|Packages)$/i, "")
    .trim();
  const useCleanedTitle =
    cleanedTitle && !(isContinuation && slugifyId(cleanedTitle) === cleanSlug);
  const sphereName = useCleanedTitle
    ? cleanedTitle
    : sphereId
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
  return { sphereId, sphereName, isContinuation, isMultiAdvanced };
}

const LIVE_SYSTEMS = new Set(["power", "might", "guile", "champions"]);

function inferSystemFromText(rawText) {
  if (/\b(?:gizmo|martial focus|base attack bonus)\b/i.test(rawText)) {
    return "might";
  }
  if (/\b(?:skill leverage|operative modifier)\b/i.test(rawText)) {
    return "guile";
  }
  return "power";
}

function resolveSphereSystemDir(classification, defaultBook, rawText) {
  const clsSys = classification?.system ?? null;
  if (clsSys && LIVE_SYSTEMS.has(clsSys)) return clsSys;
  if (clsSys === "pf1e") {
    return defaultBook === "spheres-of-might" ? "might" : "power";
  }
  const byBook = defaultBook ? SYSTEM_BY_BOOK.get(defaultBook) : null;
  return byBook ?? inferSystemFromText(rawText);
}

function isPromoDivAttrs(attrs) {
  return (
    /class\s*=\s*"[^"]*noselect/i.test(attrs) ||
    /float\s*:\s*right/i.test(attrs)
  );
}

function stripPromoLine(line, divStack) {
  let out = "";
  let cursor = 0;
  for (const match of line.matchAll(/\[\[(\/?)div_?(?:\b([^\]]*))?\]\]/gi)) {
    if (!divStack.some((d) => d.isPromo)) {
      out += line.slice(cursor, match.index);
    }
    if (match[1] === "/") {
      divStack.pop();
    } else {
      const parentPromo = divStack.some((d) => d.isPromo);
      divStack.push({
        isPromo: parentPromo || isPromoDivAttrs(match[2] ?? ""),
      });
    }
    cursor = match.index + match[0].length;
  }
  if (!divStack.some((d) => d.isPromo)) out += line.slice(cursor);
  return out;
}

function preprocessSphereRaw(rawText) {
  const normalized = normalizeQuotes(String(rawText ?? ""))
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u202f\u2060]/g, " ")
    .replace(/<INCLUDED-PAGE\b[^>]*>/gi, "")
    .replace(/\[\[module\b[^\]]*\]\][\s\S]*?\[\[\/module\]\]\n?/gi, "")
    .replace(/\[\[module\b[^\]]*\]\]\n?/gi, "")
    .replace(/\[\[html\]\][\s\S]*?\[\[\/html\]\]\n?/gi, "")
    .replace(/\[\[\/?(?:toc|=|f<|f>|size|span|a)\b[^\]]*\]\]/gi, "")
    .replace(/\[\[(?:image|include)\b[^\]]*\]\]/gi, "");

  const divStack = [];
  const out = [];
  for (const line of normalized.split("\n")) {
    const hadPromo = divStack.some((d) => d.isPromo);
    const cleaned = stripPromoLine(line, divStack);
    const hasTag = /\[\[\/?div_?(?:\b[^\]]*)?\]\]/i.test(line);
    if (cleaned.trim() !== "" || (!hadPromo && !hasTag)) out.push(cleaned);
  }
  return out.join("\n").trim();
}

function parseGenericTabMatches(bodyText) {
  const tvMatch = bodyText.match(/\[\[tabview\]\]([\s\S]*?)\[\[\/tabview\]\]/i);
  if (!tvMatch) return null;
  const startIdx = tvMatch.index;
  const endIdx = startIdx + tvMatch[0].length;
  const tabs = [
    ...tvMatch[1].matchAll(/\[\[tab\s+([^\]]+)\]\]([\s\S]*?)\[\[\/tab\]\]/gi),
  ].map((m) => {
    const title = normalizeQuotes(m[1]).trim();
    const rawText = m[2].trim();
    const nonEmpty = rawText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const inc =
      nonEmpty.length === 1
        ? nonEmpty[0].match(/^\[\[include\s+([^\]]+)\]\]$/i)
        : null;
    return {
      title,
      edition: null,
      rawText,
      isIncludeOnly: Boolean(inc),
      includeTarget: inc?.[1]?.trim() ?? null,
    };
  });
  return {
    tabs,
    sharedPreface: bodyText.slice(0, startIdx).trim(),
    sharedSuffix: bodyText.slice(endIdx).trim(),
  };
}

function unwrapUnclosedTabview(bodyText) {
  return bodyText
    .replace(/^\s*\[\[tabview\]\]\s*\n?/im, "")
    .replace(/^\s*\[\[tab\s+([^\]]+)\]\]\s*\n?/im, "");
}

function isAuthorNoteTab(tab) {
  if (!/author['’]?s?\s+note/i.test(tab.title)) return false;
  return !/\b(?:talents?|feats?|drawbacks?|packages)\b/i.test(tab.rawText);
}

function extractSphereTabs(bodyText, baseEdition) {
  const edTabs = extractEditionTabs(bodyText);
  if (edTabs.hasEditionTabs) {
    return { isTabbed: true, ...edTabs, authorNoteRaw: "" };
  }
  const generic = parseGenericTabMatches(bodyText);
  if (!generic) {
    return {
      isTabbed: false,
      tabs: [
        {
          title: "",
          edition: baseEdition,
          rawText: unwrapUnclosedTabview(bodyText),
          isIncludeOnly: false,
          includeTarget: null,
        },
      ],
      sharedPreface: "",
      sharedSuffix: "",
      authorNoteRaw: "",
    };
  }
  const authorTabs = generic.tabs.filter(isAuthorNoteTab);
  const contentTabs = generic.tabs.filter((t) => !isAuthorNoteTab(t));
  const authorNoteRaw = authorTabs.map((t) => t.rawText).join("\n\n");
  if (contentTabs.length <= 1 && generic.tabs.every((t) => !t.isIncludeOnly)) {
    const combined = [
      generic.sharedPreface,
      authorNoteRaw,
      contentTabs[0]?.rawText ?? "",
      generic.sharedSuffix,
    ]
      .filter(Boolean)
      .join("\n\n");
    return {
      isTabbed: false,
      tabs: [
        {
          title: contentTabs[0]?.title ?? "",
          edition: baseEdition,
          rawText: combined,
          isIncludeOnly: false,
          includeTarget: null,
        },
      ],
      sharedPreface: "",
      sharedSuffix: "",
      authorNoteRaw: "",
    };
  }
  return {
    isTabbed: true,
    tabs: contentTabs,
    sharedPreface: generic.sharedPreface,
    sharedSuffix: generic.sharedSuffix,
    authorNoteRaw,
  };
}

// ─── Heading tree & inline metadata parsing ─────────────────────────────────

function splitHeadingTreeLocal(rawText) {
  const lines = String(rawText ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const root = { level: 0, title: "", rawTitle: "", lines: [], children: [] };
  const stack = [root];
  for (const line of lines) {
    const match = line.trim().match(/^(\+{1,6})\*?\s+(.+)$/);
    if (!match) {
      stack[stack.length - 1].lines.push(line);
      continue;
    }
    const level = match[1].length;
    const rawTitle = match[2].trim();
    const title = normalizeQuotes(stripWikidotColor(rawTitle)).trim();
    const node = { level, title, rawTitle, lines: [], children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  return root;
}

function pushBracketToken(token, tags, bracketCitations) {
  const lower = token.toLowerCase();
  if (ABILITY_BRACKET_TAGS.has(lower)) {
    const tagId = slugifyId(lower);
    if (!tags.includes(tagId)) tags.push(tagId);
  } else {
    bracketCitations.push(token);
  }
}

function collectBracketPieces(title, tags, bracketCitations) {
  for (const match of title.matchAll(/\[([^\]]+)\]/g)) {
    const raw = match[1].trim();
    if (!raw) continue;
    if (ABILITY_BRACKET_TAGS.has(raw.toLowerCase())) {
      pushBracketToken(raw, tags, bracketCitations);
      continue;
    }
    for (const part of raw.split(/[,;/]/).map((p) => p.trim())) {
      if (part) pushBracketToken(part, tags, bracketCitations);
    }
  }
}

function mapParenPiece(rawPiece, knownTags) {
  const lower = rawPiece.trim().toLowerCase();
  if (!lower) return null;
  if (Object.hasOwn(PAREN_TAG_SYNONYMS, lower)) {
    return PAREN_TAG_SYNONYMS[lower];
  }
  const slug = slugifyId(lower);
  if (knownTags.has(slug)) return [slug];
  return null;
}

function parseParenGroup(inner, knownTags) {
  const trimmed = inner.trim();
  const reqMatch = trimmed.match(/^requires\s+(.+)$/i);
  if (reqMatch) {
    return { recognized: true, requires: reqMatch[1].trim(), tags: [] };
  }
  if (/^(?:Ex|Su|Sp|Old Feat)$/i.test(trimmed)) {
    return { recognized: true, requires: null, tags: [] };
  }
  const pieces = trimmed
    .split(/\s*,\s*|\s*\/\s*|\s+and\s+|\s+or\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (pieces.length === 0)
    return { recognized: false, requires: null, tags: [] };
  const mapped = [];
  for (const piece of pieces) {
    const hit = mapParenPiece(piece, knownTags);
    if (!hit) return { recognized: false, requires: null, tags: [] };
    mapped.push(...hit);
  }
  return { recognized: true, requires: null, tags: mapped };
}

function stripAndCollectParens(title, knownTags, tags, requiresList) {
  return title
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => {
      const parsed = parseParenGroup(inner, knownTags);
      if (!parsed.recognized) return full;
      if (parsed.requires) requiresList.push(parsed.requires);
      for (const t of parsed.tags) {
        if (!tags.includes(t)) tags.push(t);
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function parseSphereHeading(rawTitle, knownTags) {
  let clean = normalizeQuotes(stripWikidotColor(rawTitle))
    .replace(/\[\*?https?:\/\/[^\s\]]+\s+([^\]]+)\]/gi, "$1")
    .replace(/\*\*|\/\//g, "")
    .trim();
  const isWikilinkHeading = /^\[\[\[/.test(clean);
  clean = clean
    .replace(/\[\[\[([^\]|]+)\|([^\]]+)\]\]\]/g, "$2")
    .replace(/\[\[\[([^\]]+)\]\]\]/g, "$1");

  const tags = [];
  const bracketCitations = [];
  collectBracketPieces(clean, tags, bracketCitations);
  clean = clean.replace(/\s*\[[^\]]+\]/g, "").trim();

  const requiresList = [];
  const name = stripAndCollectParens(clean, knownTags, tags, requiresList);
  const id = slugifyId(name);
  return {
    name: name || id,
    id,
    tags: tags.sort(),
    bracketCitations,
    requiresList,
    isWikilinkHeading,
  };
}

function extractNodeSourceLine(lines) {
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const trimmed = lines[i].trim();
    if (SOURCE_LINE_RE.test(trimmed)) return trimmed;
  }
  return "";
}

function resolveNodeBook(
  parsedHeading,
  lines,
  defaultBook,
  lexicon,
  fallback = {},
) {
  const sourceLine = extractNodeSourceLine(lines);
  if (parsedHeading.bracketCitations.length === 0 && !sourceLine) {
    return { bookSlug: defaultBook, quarantined: null };
  }
  const dtrpgIds = extractDtrpgIds(sourceLine);
  const res = resolveBookFromSource({
    lexicon,
    bracketKeys: parsedHeading.bracketCitations,
    sourceLine,
    dtrpgIds,
    defaultBook,
  });
  if (res.matchedBy === "quarantine") {
    if (/^Delegating citation\b/.test(res.warning ?? "")) {
      const existingBook = resolveUniqueExistingBook(
        fallback.contentDir,
        fallback.existingSubpath,
      );
      if (existingBook) return { bookSlug: existingBook, quarantined: null };
    }
    return {
      bookSlug: null,
      quarantined: {
        id: parsedHeading.id,
        name: parsedHeading.name,
        reason: res.warning ?? "Unresolved source citation",
      },
    };
  }
  return { bookSlug: res.slug ?? defaultBook, quarantined: null };
}

function serializeTreeNode(node) {
  const out = [...node.lines];
  for (const child of node.children) {
    out.push(`${"+".repeat(child.level)} ${child.rawTitle}`);
    out.push(...serializeTreeNode(child));
  }
  return out;
}

function formatRequiresLead(requiresList) {
  return requiresList
    .map((r) => {
      const clean = r.trim().replace(/\.+$/, "");
      return `*Requires ${clean}.*`;
    })
    .join(" ");
}

function extractLeadingBodyRequires(convertedBody, headingRequires) {
  const match = convertedBody.match(/^\(requires\s+([^)]+)\)\s+([\s\S]+)$/i);
  if (!match) return { body: convertedBody, requiresList: headingRequires };
  return {
    body: match[2].trimStart(),
    requiresList: [...headingRequires, match[1].trim()],
  };
}

function convertNodeBody(rawLines, linkResolver, requiresList = []) {
  const rawSource = rawLines.join("\n").trim();
  const converted = rawSource
    ? convertWikidotToMarkdown(rawSource, { linkResolver })
    : "";
  const extracted = extractLeadingBodyRequires(converted, requiresList);
  if (extracted.requiresList.length === 0) return extracted;
  const prefix = formatRequiresLead(extracted.requiresList);
  return {
    body: extracted.body ? `${prefix}\n\n${extracted.body}` : prefix,
    requiresList: extracted.requiresList,
  };
}

function buildItemFrontmatter({ id, name, editionField, tags, extra = {} }) {
  return {
    id,
    name,
    ...extra,
    ...(editionField ? { edition: editionField } : {}),
    tags,
  };
}

function extractPartnerSphereSlug(rawMatch, currentSphereId) {
  const raw = rawMatch.trim().toLowerCase();
  if (slugifyId(raw) === currentSphereId) return null;
  const words = raw.split(/\s+/);
  const spherePhrase = KNOWN_MULTI_WORD_SPHERES.has(raw)
    ? raw
    : words[words.length - 1];
  if (NON_PARTNER_SPHERES.has(spherePhrase)) return null;
  const slug = slugifyId(spherePhrase);
  return slug && slug !== currentSphereId ? slug : null;
}

function detectDualSphere(body, currentSphereId, isDualTagged) {
  if (!isDualTagged) return undefined;
  const prereqLine =
    body.match(/^\*\*Prerequisites?:\*\*\s*([^\n]+)/im)?.[1] ?? body;
  const candidates = new Set();
  for (const m of prereqLine.matchAll(
    /\b([A-Za-z]+(?:\s+[A-Za-z]+)?)\s+sphere\b/gi,
  )) {
    const slug = extractPartnerSphereSlug(m[1], currentSphereId);
    if (slug) candidates.add(slug);
  }
  return candidates.size === 1 ? [...candidates][0] : "any";
}

// ─── Entry emission & deduplication ─────────────────────────────────────────

function addPlannedItem(state, item) {
  const key = `${item.relPath}`;
  const existing = state.itemsByPath.get(key);
  if (!existing) {
    state.itemsByPath.set(key, item);
    return;
  }
  const mergedTags = [
    ...new Set([
      ...(existing.frontmatter.tags ?? []),
      ...(item.frontmatter.tags ?? []),
    ]),
  ].sort();
  existing.frontmatter.tags = mergedTags;
  if (!existing.body.trim() && item.body.trim()) {
    existing.body = item.body;
    existing.sourceBlock = item.sourceBlock;
  }
  if (!existing.frontmatter.requires && item.frontmatter.requires) {
    existing.frontmatter.requires = item.frontmatter.requires;
  }
}

function makeItemContext(tab, ctx) {
  return {
    ...ctx,
    tabBook: tab.bookSlug,
    tabEdition: tab.edition,
  };
}

function resolveItemEdition(bookSlug, tabCtx) {
  const bookEdition = tabCtx.lexicon.bookMeta.get(bookSlug)?.edition ?? null;
  if (bookSlug !== tabCtx.tabBook && !bookEdition) return undefined;
  return resolveEditionField(
    tabCtx.tabEdition,
    tabCtx.systemDir,
    bookSlug,
    tabCtx.lexicon,
  );
}

function emitTalentEntry(node, tier, tabCtx, opts = {}) {
  const parsed = parseSphereHeading(node.rawTitle, tabCtx.knownTags);
  const rawLines = opts.linesOverride ?? serializeTreeNode(node);
  const bodyResult = convertNodeBody(
    rawLines,
    tabCtx.linkResolver,
    parsed.requiresList,
  );
  const body = bodyResult.body;
  if (!body.trim()) return null;

  const targetSphere = opts.sphereOverride ?? tabCtx.sphereId;
  const resolved = resolveNodeBook(
    parsed,
    rawLines,
    tabCtx.tabBook,
    tabCtx.lexicon,
    {
      contentDir: tabCtx.contentDir,
      existingSubpath: `${tabCtx.systemDir}/spheres/${targetSphere}/talents/${parsed.id}.md`,
    },
  );
  if (resolved.quarantined) {
    tabCtx.quarantined.push({
      slug: tabCtx.slug,
      kind: "talent",
      ...resolved.quarantined,
    });
    return null;
  }

  const tags = [...new Set([...parsed.tags, ...(opts.extraTags ?? [])])].sort();
  const dualSphere = detectDualSphere(
    body,
    targetSphere,
    tags.includes("dual-sphere"),
  );
  const requires =
    bodyResult.requiresList.length > 0
      ? bodyResult.requiresList
          .map((r) => r.trim().replace(/\.+$/, ""))
          .join("; ")
      : undefined;
  const editionField = resolveItemEdition(resolved.bookSlug, tabCtx);
  const item = {
    relPath: `${resolved.bookSlug}/${tabCtx.systemDir}/spheres/${targetSphere}/talents/${parsed.id}.md`,
    frontmatter: buildItemFrontmatter({
      id: parsed.id,
      name: parsed.name,
      editionField,
      tags,
      extra: {
        tier,
        ...(dualSphere ? { dualSphere } : {}),
        ...(requires ? { requires } : {}),
      },
    }),
    body,
    sourceBlock: rawLines.join("\n"),
  };
  addPlannedItem(tabCtx, item);
  return { id: parsed.id, name: parsed.name, tags };
}

const IGNORED_FEAT_PREFIXES = new Set([
  "new",
  "dual-sphere",
  "sphere",
  "combat",
]);

function resolveFeatCategory(sectionTitle, parsedTags, sphereId) {
  const m = sectionTitle.trim().match(/^(.+?)\s+feats$/i);
  if (m) {
    const rawPrefix = slugifyId(m[1]);
    if (
      IGNORED_FEAT_PREFIXES.has(rawPrefix) ||
      rawPrefix.includes("polished")
    ) {
      return sphereId;
    }
    const prefix = slugifyId(m[1].replace(/\s+sphere$/i, ""));
    if (prefix && prefix !== sphereId) return prefix;
  }
  return parsedTags.includes("teamwork") ? "teamwork" : sphereId;
}

function recordFeatCategoryFlags(category, tags, tabCtx) {
  if (category !== tabCtx.sphereId && !tags.includes(category)) {
    tabCtx.extraFeatTags.add(category);
  }
  if (tags.includes("combat")) tabCtx.hasCombatFeats = true;
  if (tags.includes("dual-sphere")) tabCtx.hasDualFeats = true;
  tabCtx.hasFeats = true;
}

function emitFeatEntry(node, sectionTitle, tabCtx) {
  const parsed = parseSphereHeading(node.rawTitle, tabCtx.knownTags);
  const rawLines = serializeTreeNode(node);
  const { body } = convertNodeBody(
    rawLines,
    tabCtx.linkResolver,
    parsed.requiresList,
  );
  const isEmptyStub =
    parsed.isWikilinkHeading && !/\*\*(?:Benefit|Prerequisites?):/i.test(body);
  if (isEmptyStub || !body.trim()) return;

  const resolved = resolveNodeBook(
    parsed,
    rawLines,
    tabCtx.tabBook,
    tabCtx.lexicon,
  );
  if (resolved.quarantined) {
    tabCtx.quarantined.push({
      slug: tabCtx.slug,
      kind: "feat",
      ...resolved.quarantined,
    });
    return;
  }

  const extraTags = /dual\s+sphere\s+feats/i.test(sectionTitle)
    ? ["dual-sphere"]
    : [];
  const tags = [...new Set([...parsed.tags, ...extraTags])].sort();
  const fallbackCategory = resolveFeatCategory(
    sectionTitle,
    tags,
    tabCtx.sphereId,
  );
  const { category, featId } = resolveExistingFeatIdentity({
    existingFeatCategories: tabCtx.existingFeatCategories,
    bookSlug: resolved.bookSlug,
    systemDir: tabCtx.systemDir,
    featId: parsed.id,
    isMythic: tags.includes("mythic") || fallbackCategory === "mythic",
    fallbackCategory,
  });
  const relPath = `${resolved.bookSlug}/${tabCtx.systemDir}/feats/${category}/${featId}.md`;
  const existingFm = readExistingEntryFrontmatter(tabCtx.contentDir, relPath);
  const existingTags = Array.isArray(existingFm?.tags)
    ? existingFm.tags.filter((tag) => typeof tag === "string" && tag.trim())
    : [];
  const mergedTags = [...new Set([...tags, ...existingTags])].sort();
  recordFeatCategoryFlags(category, mergedTags, tabCtx);

  const detectedDualSphere = detectDualSphere(
    body,
    tabCtx.sphereId,
    mergedTags.includes("dual-sphere"),
  );
  const existingSphere =
    typeof existingFm?.sphere === "string" && existingFm.sphere.trim()
      ? existingFm.sphere.trim()
      : null;
  const existingDualSphere =
    typeof existingFm?.dualSphere === "string" && existingFm.dualSphere.trim()
      ? existingFm.dualSphere.trim()
      : undefined;
  const sphere = existingSphere ?? tabCtx.sphereId;
  const dualSphere =
    existingSphere && existingSphere !== tabCtx.sphereId
      ? existingDualSphere
      : (detectedDualSphere ?? existingDualSphere);
  const editionField = resolveItemEdition(resolved.bookSlug, tabCtx);
  addPlannedItem(tabCtx, {
    relPath,
    frontmatter: buildItemFrontmatter({
      id: featId,
      name: parsed.name,
      editionField,
      tags: mergedTags,
      extra: {
        sphere,
        ...(dualSphere ? { dualSphere } : {}),
        tier: "feat",
      },
    }),
    body,
    sourceBlock: rawLines.join("\n"),
  });
}

function emitDrawbackOrBoonEntry(node, kind, tabCtx) {
  const parsed = parseSphereHeading(node.rawTitle, tabCtx.knownTags);
  const rawLines = serializeTreeNode(node);
  const { body } = convertNodeBody(
    rawLines,
    tabCtx.linkResolver,
    parsed.requiresList,
  );
  if (!body.trim()) return;

  const resolved = resolveNodeBook(
    parsed,
    rawLines,
    tabCtx.tabBook,
    tabCtx.lexicon,
  );
  if (resolved.quarantined) {
    tabCtx.quarantined.push({
      slug: tabCtx.slug,
      kind,
      ...resolved.quarantined,
    });
    return;
  }

  const editionField = resolveItemEdition(resolved.bookSlug, tabCtx);
  const subPath =
    kind === "boon"
      ? `casting-traditions/boons/${parsed.id}.md`
      : kind === "general-drawback"
        ? `casting-traditions/drawbacks/general/${parsed.id}.md`
        : `casting-traditions/drawbacks/spheres/${tabCtx.sphereId}/${parsed.id}.md`;
  addPlannedItem(tabCtx, {
    relPath: `${resolved.bookSlug}/${tabCtx.systemDir}/${subPath}`,
    frontmatter: buildItemFrontmatter({
      id: parsed.id,
      name: parsed.name,
      editionField,
      tags: parsed.tags,
    }),
    body,
    sourceBlock: rawLines.join("\n"),
  });
}

// ─── Section handlers ───────────────────────────────────────────────────────

function collectLeafEntries(node) {
  const entries = [];
  const walk = (curr, label) => {
    const hasSubContainers = curr.children.some((c) => c.children.length > 0);
    for (const child of curr.children) {
      if (child.level <= 3 && child.children.length > 0) {
        walk(child, child.title);
      } else if (hasSubContainers && child.level === 3) {
        entries.push({ node: child, subLabel: label });
      } else {
        entries.push({ node: child, subLabel: label });
      }
    }
  };
  walk(node, node.title);
  return entries;
}

function isMainBasicSectionLabel(label, sphereName) {
  const norm = label.toLowerCase();
  const base = sphereName.toLowerCase();
  return norm === `${base} talents` || norm === `${base} sphere talents`;
}

function inferSectionTags(sectionTitle, emittedList, sphereName) {
  if (
    emittedList.length === 0 ||
    isMainBasicSectionLabel(sectionTitle, sphereName)
  ) {
    return [];
  }
  const headingWords = new Set(
    sectionTitle
      .toLowerCase()
      .replace(/\btalents?\b/gi, "")
      .split(/[\s/,&]+|\band\b/i)
      .map((w) => slugifyId(w))
      .filter(Boolean),
  );
  const counts = new Map();
  for (const entry of emittedList) {
    for (const t of entry.tags) {
      if (CROSS_CUTTING_TAGS.has(t)) continue;
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  const headingMatched = [...counts.keys()].filter((t) => headingWords.has(t));
  if (headingMatched.length > 0) return headingMatched.sort();
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([t]) => t)
    .sort();
}

function handleTalentSection(node, tier, tabCtx) {
  tabCtx.seenTalentOrFeat = true;
  const parsedTitle = parseSphereHeading(node.rawTitle, tabCtx.knownTags);
  const label = parsedTitle.name;
  const preambleRaw = node.lines.join("\n").trim();
  if (preambleRaw && !BOILERPLATE_PREAMBLE_RE.test(preambleRaw)) {
    const preambleMd = convertWikidotToMarkdown(preambleRaw, {
      linkResolver: tabCtx.linkResolver,
    });
    if (preambleMd && !tabCtx.isContinuation) {
      tabCtx.overviewParts.push(`## ${label}\n\n${preambleMd}`);
      tabCtx.overviewSourceParts.push(`++ ${label}`, preambleRaw);
    }
  }

  const leaves = collectLeafEntries(node);
  const emitted = [];
  for (const { node: child } of leaves) {
    const res = emitTalentEntry(child, tier, tabCtx);
    if (res) emitted.push(res);
  }
  tabCtx.talentSections.push({
    label,
    tier,
    tags:
      tier === "basic"
        ? inferSectionTags(label, emitted, tabCtx.sphereName)
        : [],
  });
}

function handlePackageSection(node, tabCtx) {
  const parsedTitle = parseSphereHeading(node.rawTitle, tabCtx.knownTags);
  const markers = [];
  const sourceMarkers = [];
  for (const child of node.children) {
    const res = emitTalentEntry(child, "base", tabCtx, {
      extraTags: ["package"],
    });
    if (res) {
      markers.push(`[${res.name}]`);
      sourceMarkers.push(`[${res.name}]`);
    }
  }
  const { body: intro } = convertNodeBody(node.lines, tabCtx.linkResolver);
  const parts = [`## ${parsedTitle.name}`, intro, ...markers].filter(Boolean);
  tabCtx.overviewParts.push(parts.join("\n\n"));
  tabCtx.overviewSourceParts.push(
    `++ ${parsedTitle.name}`,
    node.lines.join("\n"),
    ...sourceMarkers,
  );
}

function isOverviewRuleChild(child) {
  return (
    child.level === 3 &&
    (OVERVIEW_RULES_HEADING_RE.test(child.title) || child.children.length === 0)
  );
}

function isBaseSubAbilityChild(child) {
  return (
    child.level === 4 &&
    (BASE_SUB_ABILITY_RE.test(child.rawTitle) || /^smash$/i.test(child.title))
  );
}

function partitionBaseChildren(node) {
  const baseLines = [...node.lines];
  const subTalents = [];
  const packageChildren = [];
  const overviewRules = [];
  for (const child of node.children) {
    if (child.level === 3 && /\bpackage$/i.test(child.title)) {
      packageChildren.push(child);
    } else if (isOverviewRuleChild(child)) {
      overviewRules.push(child);
    } else if (isBaseSubAbilityChild(child)) {
      subTalents.push(child);
    } else {
      baseLines.push(`${"+".repeat(child.level)} ${child.rawTitle}`);
      baseLines.push(...serializeTreeNode(child));
    }
  }
  return { baseLines, subTalents, packageChildren, overviewRules };
}

function emitMarkerTalent(node, tabCtx, opts = {}) {
  const res = emitTalentEntry(node, "base", tabCtx, opts);
  if (!res) return;
  tabCtx.overviewParts.push(`[${res.name}]`);
  tabCtx.overviewSourceParts.push(`[${res.name}]`);
}

function handleBaseAbilityNode(node, tabCtx) {
  const { baseLines, subTalents, packageChildren, overviewRules } =
    partitionBaseChildren(node);
  emitMarkerTalent(node, tabCtx, { linesOverride: baseLines });
  for (const sub of subTalents) emitMarkerTalent(sub, tabCtx);
  for (const pkg of packageChildren) {
    emitMarkerTalent(pkg, tabCtx, { extraTags: ["package"] });
  }
  for (const ruleNode of overviewRules) {
    appendOverviewSection(ruleNode, tabCtx);
  }
}

function appendOverviewSection(node, tabCtx) {
  const parsed = parseSphereHeading(node.rawTitle, tabCtx.knownTags);
  const rawLines = serializeTreeNode(node);
  const { body } = convertNodeBody(rawLines, tabCtx.linkResolver);
  if (!body.trim()) return;
  tabCtx.overviewParts.push(`## ${parsed.name}\n\n${body}`);
  tabCtx.overviewSourceParts.push(`++ ${parsed.name}`, rawLines.join("\n"));
}

function handleWildMagicSection(node, tabCtx) {
  const rawLines = serializeTreeNode(node);
  const { body } = convertNodeBody(rawLines, tabCtx.linkResolver);
  if (!body.trim() || !/\|/.test(body)) return;

  const editionField = resolveItemEdition(tabCtx.tabBook, tabCtx);
  addPlannedItem(tabCtx, {
    relPath: `${tabCtx.tabBook}/${tabCtx.systemDir}/articles/wild-magic-${tabCtx.sphereId}.md`,
    frontmatter: buildItemFrontmatter({
      id: `wild-magic-${tabCtx.sphereId}`,
      name: `${tabCtx.sphereName} Wild Magic Table`,
      editionField,
      tags: ["wild-magic"],
    }),
    body,
    sourceBlock: rawLines.join("\n"),
  });
}

function handleFeatSection(node, tabCtx) {
  tabCtx.seenTalentOrFeat = true;
  for (const { node: child, subLabel } of collectLeafEntries(node)) {
    emitFeatEntry(child, subLabel, tabCtx);
  }
}

function handleDrawbackOrBoonSection(node, kind, tabCtx) {
  for (const { node: child } of collectLeafEntries(node)) {
    emitDrawbackOrBoonEntry(child, kind, tabCtx);
  }
}

function handleMultiAdvancedSection(node, tabCtx) {
  const match = node.title.match(/^advanced\s+(.+?)\s+talents$/i);
  if (!match) return;
  const targetSphere = slugifyId(match[1]);
  for (const child of node.children) {
    emitTalentEntry(child, "advanced", tabCtx, {
      sphereOverride: targetSphere,
    });
  }
}

const SECTION_PATTERNS = [
  { kind: "wild-magic", re: /^wild\s+magic$/i },
  { kind: "skip-stub", re: SKIP_STUB_HEADING_RE },
  {
    kind: "general-drawbacks",
    re: /^(?:new\s+)?(?:general|casting)\s+drawbacks?$/i,
  },
  { kind: "boons", re: /^(?:new\s+)?casting\s+boons?$/i },
  {
    kind: "sphere-drawbacks",
    re: /(?:sphere-specific\s+|new\s+sphere-specific\s+|new\s+casting\s+)?drawbacks?$/i,
  },
  { kind: "feats", re: /\bfeats$/i },
  { kind: "feats", re: /^new\s+feats$/i },
  { kind: "talents", re: /\btalents$/i },
  { kind: "talents", re: /^bearacteristics$/i },
  { kind: "packages", re: /\bpackages$/i },
];

function isOverviewRulesSection(node, tabCtx, preTalentCount) {
  return (
    tabCtx.seenTalentOrFeat ||
    OVERVIEW_RULES_HEADING_RE.test(node.title) ||
    NOTE_HEADING_RE.test(node.title) ||
    (preTalentCount > 4 && node.children.length === 0)
  );
}

function classifySphereSection(node, tabCtx, preTalentCount) {
  if (tabCtx.isMultiAdvanced) return "multi-advanced";
  const matched = SECTION_PATTERNS.find((rule) => rule.re.test(node.title));
  if (matched) return matched.kind;
  return isOverviewRulesSection(node, tabCtx, preTalentCount)
    ? "overview-rules"
    : "base-ability";
}

function processSphereWrapperNode(node, tabCtx, preTalentCount) {
  const { body: intro } = convertNodeBody(node.lines, tabCtx.linkResolver);
  if (intro) {
    tabCtx.overviewParts.push(intro);
    tabCtx.overviewSourceParts.push(node.lines.join("\n"));
  }
  for (const child of node.children) {
    dispatchSectionNode(child, tabCtx, preTalentCount);
  }
}

const SECTION_DISPATCH = {
  "skip-stub": () => {},
  "multi-advanced": handleMultiAdvancedSection,
  "wild-magic": handleWildMagicSection,
  "general-drawbacks": (n, ctx) =>
    handleDrawbackOrBoonSection(n, "general-drawback", ctx),
  boons: (n, ctx) => handleDrawbackOrBoonSection(n, "boon", ctx),
  "sphere-drawbacks": (n, ctx) =>
    handleDrawbackOrBoonSection(n, "sphere-drawback", ctx),
  feats: handleFeatSection,
  talents: (n, ctx) =>
    handleTalentSection(
      n,
      /\b(?:advanced|legendary|exceptional)\b/i.test(n.title)
        ? "advanced"
        : "basic",
      ctx,
    ),
  packages: handlePackageSection,
  "overview-rules": appendOverviewSection,
  "base-ability": handleBaseAbilityNode,
};

function dispatchSectionNode(node, tabCtx, preTalentCount) {
  const norm = node.title.toLowerCase();
  if (
    norm === `${tabCtx.sphereName.toLowerCase()} sphere` &&
    node.children.length > 0
  ) {
    processSphereWrapperNode(node, tabCtx, preTalentCount);
    return;
  }
  const kind = classifySphereSection(node, tabCtx, preTalentCount);
  SECTION_DISPATCH[kind](node, tabCtx);
}

// ─── Sphere overview assembly & description extraction ──────────────────────

function extractOpeningDescription(introMarkdown) {
  if (!introMarkdown) return "";
  for (const para of introMarkdown.split(/\n{2,}/)) {
    const trimmed = para.trim();
    if (!trimmed || NON_CONTENT_INTRO_RE.test(trimmed)) continue;
    const plain = trimmed
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\*{1,3}([^*]+)\*{1,3}/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
    const sent = plain.match(/^(.+?[.!?])(?:\s|$)/);
    return (sent ? sent[1] : plain).slice(0, 280).trim();
  }
  return "";
}

function buildTalentCategories(talentSections) {
  const basicSections = talentSections.filter((s) => s.tier === "basic");
  const advSections = talentSections.filter((s) => s.tier === "advanced");
  const tagged = basicSections.filter((s) => s.tags.length > 0);
  const untagged = basicSections.filter((s) => s.tags.length === 0);
  const allBasicTags = [...new Set(tagged.flatMap((s) => s.tags))];

  const categories = [];
  for (const sec of tagged) {
    categories.push({ label: sec.label, tiers: ["basic"], tags: sec.tags });
  }
  for (const sec of untagged) {
    categories.push({
      label: sec.label,
      tiers: ["basic"],
      ...(allBasicTags.length > 0 ? { excludeTags: allBasicTags } : {}),
    });
  }
  for (const sec of advSections) {
    categories.push({ label: sec.label, tiers: ["advanced"] });
  }
  return categories;
}

function buildFeatCategories(tabCtx) {
  if (!tabCtx.hasFeats) return [];
  const extraTags = [...tabCtx.extraFeatTags].sort();
  if (tabCtx.hasCombatFeats) extraTags.push("combat");
  const excludeTags = [...new Set([...extraTags, "dual-sphere"])];
  const categories = [
    {
      label: `${tabCtx.sphereName} Feats`,
      tiers: ["feat"],
      excludeTags,
    },
  ];
  for (const tag of [...tabCtx.extraFeatTags].sort()) {
    const label = `${tag.charAt(0).toUpperCase()}${tag.slice(1)} Feats`;
    categories.push({ label, tiers: ["feat"], tags: [tag] });
  }
  if (tabCtx.hasCombatFeats) {
    categories.push({
      label: "Combat Feats",
      tiers: ["feat"],
      tags: ["combat"],
    });
  }
  if (tabCtx.hasDualFeats) {
    categories.push({
      label: "Dual Sphere Feats",
      tiers: ["feat"],
      tags: ["dual-sphere"],
    });
  }
  return categories;
}

function buildSectionDefinitions(tabCtx) {
  const sections = [];
  const talentCategories = buildTalentCategories(tabCtx.talentSections);
  if (talentCategories.length > 0) {
    sections.push({ label: "Talents", categories: talentCategories });
  }
  const featCategories = buildFeatCategories(tabCtx);
  if (featCategories.length > 0) {
    sections.push({ label: "Feats", categories: featCategories });
  }
  return sections.length > 0 ? sections : undefined;
}

function countPreTalentNodes(children) {
  let count = 0;
  for (const c of children) {
    if (
      /(?:talents?|feats?|drawbacks?|wild\s+magic|packages|bearacteristics)/i.test(
        c.title,
      )
    ) {
      break;
    }
    count++;
  }
  return count;
}

function parseSingleSphereTab(tab, tabCtx) {
  const cleanedRaw = preprocessSphereRaw(tab.rawText);
  const tree = splitHeadingTreeLocal(cleanedRaw);
  const introRaw = tree.lines.join("\n").trim();
  const introMd = introRaw
    ? convertWikidotToMarkdown(introRaw, { linkResolver: tabCtx.linkResolver })
    : "";
  if (introMd) {
    tabCtx.overviewParts.push(introMd);
    tabCtx.overviewSourceParts.push(introRaw);
  }

  const preTalentCount = countPreTalentNodes(tree.children);
  for (const node of tree.children) {
    dispatchSectionNode(node, tabCtx, preTalentCount);
  }

  if (tabCtx.isContinuation || tabCtx.isMultiAdvanced) return;

  const body = tabCtx.overviewParts.join("\n\n").trim();
  const description = extractOpeningDescription(introMd);
  const sectionDefinitions = buildSectionDefinitions(tabCtx);
  const editionField = resolveItemEdition(tabCtx.tabBook, tabCtx);

  addPlannedItem(tabCtx, {
    relPath: `${tabCtx.tabBook}/${tabCtx.systemDir}/spheres/${tabCtx.sphereId}/${tabCtx.sphereId}.md`,
    frontmatter: buildItemFrontmatter({
      id: tabCtx.sphereId,
      name: tabCtx.sphereName,
      editionField,
      tags: [],
      extra: {
        icon: tabCtx.sphereId,
        ...(description ? { description } : {}),
        ...(sectionDefinitions ? { sectionDefinitions } : {}),
      },
    }),
    body,
    sourceBlock: tabCtx.overviewSourceParts.join("\n\n"),
    allowEmptyBody: body.length === 0,
  });
}

function resolveTabsWithBooks(tabInfo, defaultBook, baseEdition, lexicon) {
  const resolved = tabInfo.tabs.map((tab) => {
    if (tab.isIncludeOnly) return { ...tab, bookSlug: null };
    const bookSlug = tabInfo.isTabbed
      ? resolveTabBook(
          tab.edition,
          tab.rawText,
          defaultBook,
          lexicon,
          tab.title,
        )
      : defaultBook;
    const bookEdition = lexicon.bookMeta.get(bookSlug)?.edition ?? null;
    return {
      ...tab,
      bookSlug,
      edition: tab.edition ?? bookEdition ?? baseEdition,
    };
  });
  const hasOriginalSibling = resolved.some((t) => t.edition === "original");
  return resolved.map((t) => ({
    ...t,
    edition:
      t.edition ?? (hasOriginalSibling && t.bookSlug ? "ultimate" : null),
  }));
}

/**
 * Parse a sphere-class Wikidot archive page into planned Markdown entries.
 * @param {{ slug?: string, rawText?: string, classification?: { category?: string, system?: string | null, edition?: string | null, defaultBook?: string | null }, lexicon?: import("../core/lexicon.mjs").BookLexicon, contentDir?: string, linkResolver?: ((target: string) => string | null) | null }} [input]
 * @returns {{ items: Array<{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, tags?: string[], [key: string]: unknown }, body: string, sourceBlock?: string, allowEmptyBody?: boolean }>, skippedTabs: Array<{ title: string, includeTarget: string | null }>, quarantined: Array<{ slug: string, kind: string, id: string, name: string, reason: string }> }}
 */
export function parseSpherePage(input = {}) {
  const { cleanSlug, activeLexicon, activeResolver, header } =
    prepareParserInput(input);
  const { classification, contentDir } = input;
  const knownTags = loadKnownTagIds(contentDir);
  const existingFeatCategories = scanExistingFeatCategories(contentDir);
  const { sphereId, sphereName, isContinuation, isMultiAdvanced } =
    deriveSphereIdentity(cleanSlug, header.title);
  const defaultBook =
    classification?.defaultBook ?? "ultimate-spheres-of-power";
  const systemDir = resolveSphereSystemDir(
    classification,
    defaultBook,
    header.bodyText,
  );
  const baseEdition =
    systemDir === "power" ? (classification?.edition ?? null) : null;

  const tabInfo = extractSphereTabs(header.bodyText, baseEdition);
  const tabsWithBooks = resolveTabsWithBooks(
    tabInfo,
    defaultBook,
    baseEdition,
    activeLexicon,
  );

  const itemsByPath = new Map();
  const skippedTabs = [];
  const quarantined = [];

  for (const tab of tabsWithBooks) {
    if (tab.isIncludeOnly) {
      skippedTabs.push({ title: tab.title, includeTarget: tab.includeTarget });
      continue;
    }
    const combinedRaw = [
      tabInfo.sharedPreface,
      tabInfo.authorNoteRaw,
      tab.rawText,
      tabInfo.sharedSuffix,
    ]
      .filter(Boolean)
      .join("\n\n");

    const tabCtx = makeItemContext(tab, {
      slug: cleanSlug,
      sphereId,
      sphereName,
      systemDir,
      isContinuation,
      isMultiAdvanced,
      lexicon: activeLexicon,
      linkResolver: activeResolver,
      contentDir,
      knownTags,
      existingFeatCategories,
      itemsByPath,
      quarantined,
      overviewParts: [],
      overviewSourceParts: [],
      talentSections: [],
      extraFeatTags: new Set(),
      hasFeats: false,
      hasCombatFeats: false,
      hasDualFeats: false,
      seenTalentOrFeat: false,
    });
    parseSingleSphereTab({ ...tab, rawText: combinedRaw }, tabCtx);
  }

  return {
    items: [...itemsByPath.values()],
    skippedTabs,
    quarantined,
  };
}
