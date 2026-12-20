// Core Markdown remark plugin for explicit `@type:id` links and prerequisite auto-linking.
// Site layers instantiate `createRemarkEntryLinks(...)` with their accepted types and resolvers.
import { visit } from "unist-util-visit";
import {
  type ExternalWikiManifest,
  lookupExternalWikiLink,
} from "../contracts/entryPlugin";

export interface MdastNode {
  type: string;
  value?: string;
  url?: string;
  children?: MdastNode[];
}

export interface MdastParagraphNode extends MdastNode {
  type: "paragraph";
  children: MdastNode[];
}

interface VFileLike {
  path?: string;
  history?: string[];
}

export interface EntryResolvers {
  resolveSphere: (name: string, base: string) => string | null;
  resolveTalent: (
    name: string,
    base: string,
    sphereUrl?: string,
  ) => string | null;
  resolveFeat: (name: string, base: string) => string | null;
  resolveClass?: (name: string, base: string) => string | null;
}

interface RemarkEntryLinksPluginConfig {
  /** Accepted `@type:` names (joined into a regex alternation). */
  readonly entryTypes: readonly string[];
  /** Type aliases (e.g. `{ ability: "talent" }`). */
  readonly typeAliases?: Readonly<Record<string, string>>;
  /** Resolve an explicit `@type:id` link. */
  readonly getEntryUrl: (
    type: string,
    id: string,
    base: string,
    system?: string,
    edition?: string,
  ) => string | null;
  /** Resolve a bare entry name (for prerequisite auto-linking). */
  readonly getEntryUrlByName: (
    type: string,
    name: string,
    base: string,
    system?: string,
    sphere?: string,
    edition?: string,
  ) => string | null;
  /** Derive the active edition for a source markdown file path. */
  readonly resolveEditionForFile?: (filePath?: string) => string | undefined;
  /** Optional sibling-wiki manifests for `@<wiki>:[<system>:]<type>:<id>` links. */
  readonly externalManifests?: Readonly<Record<string, ExternalWikiManifest>>;
}

interface RemarkEntryLinksOptions {
  base?: string;
  edition?: string;
  system?: string;
}

function prefixInternalPath(value: string, base: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return value;
  const basePath = base.endsWith("/") ? base.slice(0, -1) : base;
  if (!basePath) return value;
  if (
    value === basePath ||
    value.startsWith(`${basePath}/`) ||
    value.startsWith(`${basePath}?`) ||
    value.startsWith(`${basePath}#`)
  ) {
    return value;
  }
  return `${basePath}${value}`;
}

function splitIdAndFragment(rawId: string): { id: string; fragment: string } {
  const hashIndex = rawId.indexOf("#");
  if (hashIndex === -1) return { id: rawId, fragment: "" };
  return {
    id: rawId.slice(0, hashIndex),
    fragment: rawId.slice(hashIndex + 1),
  };
}

function parseSystemAndSphereFromUrl(sphereUrl?: string): {
  urlSystem?: string;
  sphere?: string;
} {
  if (!sphereUrl) return {};
  const cleanPath = sphereUrl.split(/[?#]/, 1)[0] ?? "";
  const segments = cleanPath.split("/").filter(Boolean);
  if (segments.length < 2) return {};
  return {
    urlSystem: segments[segments.length - 2],
    sphere: segments[segments.length - 1],
  };
}

export function createEntryResolvers(
  getEntryUrlByName: RemarkEntryLinksPluginConfig["getEntryUrlByName"],
  edition?: string,
  system?: string,
): EntryResolvers {
  return {
    resolveSphere: (name, base) =>
      getEntryUrlByName("sphere", name, base, system, undefined, edition),
    resolveTalent: (name, base, sphereUrl) => {
      const { urlSystem, sphere } = parseSystemAndSphereFromUrl(sphereUrl);
      return getEntryUrlByName(
        "talent",
        name,
        base,
        urlSystem ?? system,
        sphere,
        edition,
      );
    },
    resolveFeat: (name, base) =>
      getEntryUrlByName("feat", name, base, system, undefined, edition),
    resolveClass: (name, base) =>
      getEntryUrlByName("class", name, base, system, undefined, edition),
  };
}

export function createRemarkEntryLinks(config: RemarkEntryLinksPluginConfig) {
  const entryTypesPattern = config.entryTypes.join("|");
  const explicitLinkRe = new RegExp(
    `^@(?:([a-z0-9-]+):)?(${entryTypesPattern}):(.+)$`,
  );
  const explicitPrefixRe = new RegExp(
    `^@(?:([a-z0-9-]+):)?(${entryTypesPattern}):`,
  );
  const externalManifests = config.externalManifests ?? {};
  const externalWikiSlugs = Object.keys(externalManifests);
  const externalLinkRe =
    externalWikiSlugs.length > 0
      ? new RegExp(
          `^@(${externalWikiSlugs.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}):(?:([a-z0-9-]+):)?([a-z0-9-]+):(.+)$`,
        )
      : null;
  const externalPrefixRe =
    externalWikiSlugs.length > 0
      ? new RegExp(
          `^@(${externalWikiSlugs.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}):`,
        )
      : null;
  const defaultResolvers = createEntryResolvers(config.getEntryUrlByName);

  function resolveExternalWikiRef(value: string): string | null {
    if (!externalLinkRe) return null;
    const match = value.match(externalLinkRe);
    if (!match) return null;
    const [, wikiSlug, system, rawType, rawId] = match;
    const type = config.typeAliases?.[rawType] ?? rawType;
    const { id, fragment } = splitIdAndFragment(rawId);
    const resolved = lookupExternalWikiLink(externalManifests, wikiSlug, {
      type,
      id,
      system,
    });
    return resolved && fragment ? `${resolved}#${fragment}` : resolved;
  }

  function isKnownExplicitPrefix(value: string): boolean {
    return (
      explicitPrefixRe.test(value) || Boolean(externalPrefixRe?.test(value))
    );
  }

  function resolveExplicitEntryLink(
    value: string,
    base: string,
    edition?: string,
  ): string | null {
    if (externalPrefixRe?.test(value)) {
      return resolveExternalWikiRef(value);
    }
    const match = value.match(explicitLinkRe);
    if (!match) return null;

    const [, system, rawType, rawId] = match;
    const type = config.typeAliases?.[rawType] ?? rawType;
    const { id, fragment } = splitIdAndFragment(rawId);
    const resolved = config.getEntryUrl(type, id, base, system, edition);
    return resolved && fragment ? `${resolved}#${fragment}` : resolved;
  }

  function replaceEntryAndInternalLinks(
    value: string,
    base: string,
    edition?: string,
  ): string {
    return value.replace(
      /href=(["'])([^"']*)\1/g,
      (attribute, quote: string, href: string) => {
        if (href.startsWith("@")) {
          const resolved = resolveExplicitEntryLink(href, base, edition);
          if (resolved) {
            return `href=${quote}${resolved}${quote}`;
          }
          if (isKnownExplicitPrefix(href)) {
            throw new Error(
              `[remarkEntryLinks] Unresolved entry link: ${href}`,
            );
          }
          return attribute;
        }
        return `href=${quote}${prefixInternalPath(href, base)}${quote}`;
      },
    );
  }

  return function remarkEntryLinks(options: RemarkEntryLinksOptions = {}) {
    const base = options.base || "/";

    return (tree: MdastNode, file?: VFileLike) => {
      const edition =
        options.edition ??
        config.resolveEditionForFile?.(file?.path ?? file?.history?.[0]);
      const resolvers =
        edition || options.system
          ? createEntryResolvers(
              config.getEntryUrlByName,
              edition,
              options.system,
            )
          : defaultResolvers;

      visit(tree, "link", (node: MdastNode) => {
        if (typeof node.url === "string" && node.url.startsWith("@")) {
          const original = node.url;
          const resolved = resolveExplicitEntryLink(original, base, edition);
          if (resolved) {
            node.url = resolved;
          } else if (isKnownExplicitPrefix(original)) {
            throw new Error(
              `[remarkEntryLinks] Unresolved entry link: ${original}`,
            );
          }
        } else if (typeof node.url === "string") {
          node.url = prefixInternalPath(node.url, base);
        }
      });

      visit(tree, "html", (node: MdastNode) => {
        if (typeof node.value === "string") {
          node.value = replaceEntryAndInternalLinks(node.value, base, edition);
        }
      });

      const prereqParagraphs: MdastParagraphNode[] = [];
      visit(tree, "paragraph", (paraNode: MdastNode) => {
        const children = paraNode.children;
        if (!children || children.length < 2) return;
        const hasPrereq = children.some((_child, idx) =>
          isPrereqLabel(children, idx),
        );
        if (hasPrereq) prereqParagraphs.push(paraNode as MdastParagraphNode);
      });

      for (const paraNode of prereqParagraphs) {
        autoLinkCorePrerequisites(paraNode, base, resolvers);
      }
    };
  };
}

function isLineStartChild(children: MdastNode[], index: number): boolean {
  if (index === 0) return true;
  const prev = children[index - 1];
  if (prev.type === "break") return true;
  return (
    prev.type === "text" &&
    typeof prev.value === "string" &&
    /\r?\n[ \t]*$/.test(prev.value)
  );
}

function getSingleTextStrong(node: MdastNode): string | null {
  if (
    node.type === "strong" &&
    node.children?.length === 1 &&
    node.children[0].type === "text" &&
    typeof node.children[0].value === "string"
  ) {
    return node.children[0].value.trim();
  }
  return null;
}

function hasSameLineContent(value: string): boolean {
  return /^[ \t]/.test(value) && !/^[ \t]*\r?\n/.test(value);
}

function hasColonPrefix(node: MdastNode | undefined): boolean {
  return (
    node?.type === "text" &&
    typeof node.value === "string" &&
    /^\s*:/.test(node.value)
  );
}

function isLineStartNoColonPrereq(
  children: MdastNode[],
  index: number,
): boolean {
  const next = children[index + 1];
  return (
    isLineStartChild(children, index) &&
    next?.type === "text" &&
    typeof next.value === "string" &&
    hasSameLineContent(next.value)
  );
}

function isPrereqLabel(children: MdastNode[], index: number): boolean {
  const label =
    index < children.length - 1 ? getSingleTextStrong(children[index]) : null;
  if (!label) return false;
  if (label.endsWith(":")) return /^Prerequisites?:$/i.test(label);
  if (!/^Prerequisites?$/i.test(label)) return false;

  return (
    hasColonPrefix(children[index + 1]) ||
    isLineStartNoColonPrereq(children, index)
  );
}

function isFieldLabelStrong(children: MdastNode[], index: number): boolean {
  const label = getSingleTextStrong(children[index]);
  if (!label) return false;
  return label.endsWith(":") || hasColonPrefix(children[index + 1]);
}

function appendLinkedPrereqText(
  out: MdastNode[],
  value: string,
  base: string,
  resolvers: EntryResolvers,
): boolean {
  const nlIndex = value.search(/\r?\n/);
  const prereqPart = nlIndex === -1 ? value : value.slice(0, nlIndex);

  if (prereqPart) {
    const linked = parseCorePrerequisiteText(prereqPart, base, resolvers);
    if (linked) {
      out.push(...linked);
    } else {
      out.push({ type: "text", value: prereqPart });
    }
  }

  if (nlIndex !== -1) {
    out.push({ type: "text", value: value.slice(nlIndex) });
    return true;
  }

  return false;
}

export function autoLinkCorePrerequisites(
  paraNode: MdastParagraphNode,
  base: string,
  resolvers: EntryResolvers,
): void {
  const children = paraNode.children;
  const newChildren: MdastNode[] = [];
  let inPrereq = false;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (isPrereqLabel(children, i)) {
      inPrereq = true;
      newChildren.push(child);
      continue;
    }
    if (!inPrereq) {
      newChildren.push(child);
      continue;
    }
    if (child.type === "break" || isFieldLabelStrong(children, i)) {
      inPrereq = false;
      newChildren.push(child);
      continue;
    }
    if (child.type !== "text" || typeof child.value !== "string") {
      newChildren.push(child);
      continue;
    }
    if (appendLinkedPrereqText(newChildren, child.value, base, resolvers)) {
      inPrereq = false;
    }
  }

  paraNode.children = newChildren;
}

interface TextSegment {
  start: number;
  end: number;
  type: "sphere" | "talent" | "text";
  url?: string;
  text: string;
}

// fallow-ignore-next-line complexity -- prerequisite clause parser with overlapping token claims
export function parseCorePrerequisiteText(
  text: string,
  base: string,
  resolvers: EntryResolvers,
): MdastNode[] | null {
  const segments: TextSegment[] = [];
  const claimed = new Set<number>();

  const sphereRegex = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+([Ss]phere)/g;
  let match: RegExpExecArray | null;

  while ((match = sphereRegex.exec(text)) !== null) {
    const sphereName = match[1];
    const fullMatch = match[0];
    const start = match.index;
    const end = start + fullMatch.length;

    const sphereUrl = resolvers.resolveSphere(sphereName, base);
    if (!sphereUrl) continue;

    for (let i = start; i < end; i++) claimed.add(i);
    segments.push({
      start,
      end,
      type: "sphere",
      url: sphereUrl,
      text: fullMatch,
    });

    const afterSphere = text.slice(end);
    const parenMatch = afterSphere.match(/^\s*\(((?:[^()]|\([^()]*\))*)\)/);
    if (parenMatch) {
      const innerText = parenMatch[1];
      const openParenOffset = end + parenMatch[0].indexOf("(") + 1;

      for (let i = end; i < end + parenMatch[0].length; i++) claimed.add(i);

      for (const { name, start: relStart } of parseTalentListWithOffsets(
        innerText,
      )) {
        let talentName = name;
        let talentUrl = resolvers.resolveTalent(talentName, base, sphereUrl);
        if (!talentUrl) {
          talentName = name.replace(/\s+\([^)]*\)$/, "");
          if (talentName !== name) {
            talentUrl = resolvers.resolveTalent(talentName, base, sphereUrl);
          }
        }
        if (!talentUrl) continue;

        const absStart = openParenOffset + relStart;
        const absEnd = absStart + talentName.length;

        for (let i = absStart; i < absEnd; i++) claimed.add(i);
        segments.push({
          start: absStart,
          end: absEnd,
          type: "talent",
          url: talentUrl,
          text: talentName,
        });
      }
    }
  }

  for (const range of buildUnclaimedRanges(text, claimed)) {
    findBareTalents(
      text.slice(range.start, range.end),
      range.start,
      segments,
      claimed,
      base,
      resolvers,
    );
  }
  for (const range of buildUnclaimedRanges(text, claimed)) {
    findClassLevelRefs(
      text.slice(range.start, range.end),
      range.start,
      segments,
      claimed,
      base,
      resolvers,
    );
  }

  if (segments.length === 0) return null;

  segments.sort((a, b) => a.start - b.start);
  return buildNodes(text, segments);
}

function parseTalentListWithOffsets(
  innerText: string,
): { name: string; start: number; end: number }[] {
  const results: { name: string; start: number; end: number }[] = [];
  const separatorRe = /\s*,\s*(?:(?:and|or)\s+)?|\s+or\s+/gi;

  let segStart = 0;
  let sep: RegExpExecArray | null;

  while ((sep = separatorRe.exec(innerText)) !== null) {
    const raw = innerText.slice(segStart, sep.index);
    const trimmed = raw.trim();
    if (trimmed) {
      const leading = raw.indexOf(trimmed);
      results.push({
        name: trimmed,
        start: segStart + leading,
        end: segStart + leading + trimmed.length,
      });
    }
    segStart = sep.index + sep[0].length;
  }

  const raw = innerText.slice(segStart);
  const trimmed = raw.trim();
  if (trimmed) {
    const leading = raw.indexOf(trimmed);
    results.push({
      name: trimmed,
      start: segStart + leading,
      end: segStart + leading + trimmed.length,
    });
  }

  return results;
}

function buildUnclaimedRanges(
  text: string,
  claimed: Set<number>,
): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  let rangeStart = -1;
  for (let i = 0; i <= text.length; i++) {
    if (i < text.length && !claimed.has(i)) {
      if (rangeStart === -1) rangeStart = i;
    } else if (rangeStart !== -1) {
      ranges.push({ start: rangeStart, end: i });
      rangeStart = -1;
    }
  }
  return ranges;
}

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "when",
  "if",
  "you",
  "this",
  "for",
  "with",
  "your",
  "each",
  "all",
  "any",
  "both",
]);

function isRangeClaimed(
  claimed: Set<number>,
  start: number,
  end: number,
): boolean {
  for (let i = start; i < end; i++) {
    if (claimed.has(i)) return true;
  }
  return false;
}

function claimSegment(
  segments: TextSegment[],
  claimed: Set<number>,
  start: number,
  end: number,
  url: string,
  text: string,
): void {
  for (let i = start; i < end; i++) claimed.add(i);
  segments.push({ start, end, type: "talent", url, text });
}

const CLASS_PREFIX_STOPWORDS = new Set([
  ...STOPWORDS,
  "or",
  "and",
  "of",
  "as",
  "be",
  "in",
  "to",
  "must",
  "at",
  "least",
]);

function matchClassCandidate(
  phrase: string,
  phraseStart: number,
  base: string,
  resolvers: EntryResolvers,
): { name: string; start: number; url: string } | null {
  if (!resolvers.resolveClass) return null;
  const words = phrase.split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    if (i > 0 && !CLASS_PREFIX_STOPWORDS.has(words[i - 1].toLowerCase())) {
      break;
    }
    const candidate = words.slice(i).join(" ");
    if (STOPWORDS.has(candidate.toLowerCase())) continue;
    const url = resolvers.resolveClass(candidate, base);
    if (!url) continue;
    const relOffset = i === 0 ? 0 : phrase.indexOf(candidate, words[0].length);
    return { name: candidate, start: phraseStart + relOffset, url };
  }
  return null;
}

function findClassLevelRefs(
  text: string,
  offset: number,
  segments: TextSegment[],
  claimed: Set<number>,
  base: string,
  resolvers: EntryResolvers,
): void {
  if (!resolvers.resolveClass) return;
  const classLevelRe =
    /([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,2})\s+\d+(?:st|nd|rd|th)?(?:\s+level)?\b/g;
  let match: RegExpExecArray | null;

  while ((match = classLevelRe.exec(text)) !== null) {
    const matched = matchClassCandidate(match[1], match.index, base, resolvers);
    if (!matched) continue;

    const absStart = offset + matched.start;
    const absEnd = absStart + matched.name.length;
    if (isRangeClaimed(claimed, absStart, absEnd)) continue;

    claimSegment(
      segments,
      claimed,
      absStart,
      absEnd,
      matched.url,
      matched.name,
    );
  }
}

// fallow-ignore-next-line complexity -- bare talent name scanner with stopword stripping
function findBareTalents(
  text: string,
  offset: number,
  segments: TextSegment[],
  claimed: Set<number>,
  base: string,
  resolvers: EntryResolvers,
) {
  const wordRegex =
    /\p{Lu}[\p{L}]*(?:[-'’][\p{L}]+)*(?:\s+\p{Lu}[\p{L}]*(?:[-'’][\p{L}]+)*)*(?:\s+\d+)?/gu;
  let match: RegExpExecArray | null;

  while ((match = wordRegex.exec(text)) !== null) {
    let name = match[0];
    let matchStart = match.index;

    const words = name.split(/\s+/);
    if (words.length > 1 && STOPWORDS.has(words[0].toLowerCase())) {
      const rest = words.slice(1).join(" ");
      matchStart += name.indexOf(rest, words[0].length);
      name = rest;
    }

    if (STOPWORDS.has(name.toLowerCase())) continue;

    const entryUrl =
      resolvers.resolveTalent(name, base) ??
      resolvers.resolveFeat(name, base) ??
      resolvers.resolveClass?.(name, base);
    if (!entryUrl) continue;

    const absStart = offset + matchStart;
    const absEnd = absStart + name.length;
    if (isRangeClaimed(claimed, absStart, absEnd)) continue;

    claimSegment(segments, claimed, absStart, absEnd, entryUrl, name);
  }
}

function buildNodes(text: string, segments: TextSegment[]): MdastNode[] {
  const nodes: MdastNode[] = [];
  let pos = 0;

  for (const seg of segments) {
    if (seg.start > pos) {
      nodes.push({ type: "text", value: text.slice(pos, seg.start) });
    }
    nodes.push({
      type: "link",
      url: seg.url,
      children: [{ type: "text", value: seg.text }],
    });
    pos = seg.end;
  }

  if (pos < text.length) {
    nodes.push({ type: "text", value: text.slice(pos) });
  }

  return nodes;
}
