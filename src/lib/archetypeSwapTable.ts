/**
 * Progression table side of the archetype swapper. The Special column holds
 * either feature links or, at levels that no feature entry lists, plain text
 * such as "Channel energy 2d6".
 */
import {
  boundLevels,
  pickReplacers,
  type SwapFeature,
  type SwapPlan,
} from "@/lib/archetypeSwap";
import { computeBAB, formatBAB } from "@/lib/classProgression";

interface CellNames {
  archetype: (id: string) => string;
  base: (id: string) => string;
}

interface CellEntry {
  /** Base feature that the entry names, if any */
  baseId?: string;
  node: Node;
}

const ABILITY_TYPE_RE = /\s*\((?:ex|su|sp)\)$/i;
/** A sub-ability, such as "Dragon bond (wings)" */
const QUALIFIED_RE = /^[^()]+\([^()]+\)/;

/** A feature with its compiled rules text */
type RulesFeature = SwapFeature & { html: string };

/** Split a plain cell on the commas that are not inside parentheses. */
export function splitCellText(text: string): string[] {
  return text
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function startsWithName(text: string, name: string): boolean {
  if (!text.startsWith(name)) return false;
  return !/^[a-z]/.test(text.slice(name.length));
}

function matchedNameLength(text: string, name: string): number | null {
  if (startsWithName(text, name)) return name.length;
  const singular = name.endsWith("s") ? name.slice(0, -1) : null;
  if (singular && startsWithName(text, singular)) return singular.length;
  const plural = `${name}s`;
  if (startsWithName(text, plural)) return plural.length;
  return null;
}

/** The base feature that a plain cell entry names; the longest name wins. */
export function matchBaseFeature(
  text: string,
  baseNames: ReadonlyMap<string, string>,
): string | undefined {
  const entry = text.toLowerCase();
  let match: { id: string; length: number } | undefined;
  for (const [id, baseName] of baseNames) {
    const name = baseName.replace(ABILITY_TYPE_RE, "").toLowerCase();
    const length = matchedNameLength(entry, name);
    if (length === null) continue;
    if (length > (match?.length ?? 0)) match = { id, length };
  }
  return match?.id;
}

/**
 * The source table's name for a feature's sub-ability at one level, such as
 * "Dragon bond (wings)". A rendered link shows only the feature name.
 */
export function sourceSubAbility(
  sourceText: string | undefined,
  featureId: string,
  featureName: string,
): string | undefined {
  const names = new Map([[featureId, featureName]]);
  const entry = splitCellText(sourceText ?? "").find((part) =>
    matchBaseFeature(part, names),
  );
  return QUALIFIED_RE.exec(entry ?? "")?.[0];
}

/** The replacers whose rules text names the entry's sub-ability, if any do. */
function namingReplacers<F extends RulesFeature>(
  replacers: readonly F[],
  node: Node,
): readonly F[] {
  const entry =
    (node instanceof Element && node.getAttribute("data-sub-ability")) ||
    (node.textContent ?? "");
  const name = QUALIFIED_RE.exec(entry)?.[0].toLowerCase();
  if (!name) return replacers;
  const named = replacers.filter((f) => f.html.toLowerCase().includes(name));
  return named.length > 0 ? named : replacers;
}

function cellEntries(
  cell: Element,
  baseNames: ReadonlyMap<string, string>,
): CellEntry[] {
  const links = Array.from(cell.querySelectorAll("a.table-feature-link"));
  if (links.length > 0) {
    return links.map((link) => ({
      baseId: link.getAttribute("href")?.slice(1),
      node: link,
    }));
  }
  if (cell.children.length > 0) return [];
  return splitCellText(cell.textContent ?? "").map((text) => ({
    baseId: matchBaseFeature(text, baseNames),
    node: document.createTextNode(text),
  }));
}

function replacementLink(feature: SwapFeature, names: CellNames): Node {
  const link = document.createElement("a");
  link.href = `#${feature.featureId}`;
  link.className = "table-feature-link table-archetype-feature";
  const replaced = feature.replaces.map(names.base).join(", ");
  link.title = `${names.archetype(feature.archetypeId)} replaces ${replaced}`;
  link.textContent = feature.name;
  return link;
}

function alteredEntry(
  entry: Node,
  alterers: readonly SwapFeature[],
  names: CellNames,
): Node {
  const fragment = document.createDocumentFragment();
  fragment.append(entry);
  for (const id of new Set(alterers.map((f) => f.archetypeId))) {
    const badge = document.createElement("span");
    badge.className = "table-altered-badge";
    badge.title = `Altered by ${names.archetype(id)}`;
    badge.textContent = ` (${names.archetype(id)} Altered)`;
    fragment.append(badge);
  }
  return fragment;
}

/** The replacers that take this base feature at this level. */
function replacersAt<F extends RulesFeature>(
  replacers: readonly F[],
  level: number,
  baseName: string,
): F[] {
  return replacers.filter((f) => {
    const bound = boundLevels(f.html, baseName);
    return bound.length === 0 || bound.includes(level);
  });
}

function swapCell<F extends RulesFeature>(
  cell: Element,
  level: number,
  plan: SwapPlan<F>,
  names: CellNames,
  baseNames: ReadonlyMap<string, string>,
): void {
  const entries = cellEntries(cell, baseNames);
  const touched = entries.some(
    ({ baseId = "" }) => plan.replaced.has(baseId) || plan.altered.has(baseId),
  );
  if (!touched) return;

  const listed = new Set<string>();
  const nodes = entries.flatMap(({ baseId = "", node }) => {
    const replacers = replacersAt(
      plan.replaced.get(baseId) ?? [],
      level,
      baseNames.get(baseId) ?? baseId,
    );
    if (replacers.length === 0) {
      const alterers = plan.altered.get(baseId);
      return [alterers ? alteredEntry(node, alterers, names) : node];
    }
    const named = namingReplacers(replacers, node);
    const fresh = pickReplacers(named, level).filter(
      (f) => !listed.has(f.featureId),
    );
    for (const feature of fresh) listed.add(feature.featureId);
    return fresh.map((feature) => replacementLink(feature, names));
  });
  cell.replaceChildren(
    ...nodes.flatMap((node, index) => (index > 0 ? [", ", node] : [node])),
  );
}

function tableColumnCells(
  root: ParentNode,
  headerPattern: RegExp,
): { level: number; cell: Element }[] {
  const table = root.querySelector(".class-progression-table");
  if (!table) return [];
  const headers = Array.from(table.querySelectorAll("thead th"));
  const column = headers.findIndex((th) =>
    headerPattern.test(th.textContent ?? ""),
  );
  if (column < 0) return [];
  return Array.from(table.querySelectorAll("tbody tr")).flatMap(
    (row, index) => {
      const cell = row.children[column];
      return cell ? [{ level: index + 1, cell }] : [];
    },
  );
}

/** The Special cell of each level; row N of the table body is level N. */
function specialCells(root: ParentNode): { level: number; cell: Element }[] {
  return tableColumnCells(root, /special/i);
}

const VALID_BAB_PROGRESSIONS = new Set(["full", "3/4", "half"]);

/** Rewrite the Base Attack Bonus column when an archetype overrides BAB progression. */
export function applyBabOverride(
  root: ParentNode,
  progression: string,
  archetypeName: string,
): void {
  if (!VALID_BAB_PROGRESSIONS.has(progression)) return;
  for (const { level, cell } of tableColumnCells(
    root,
    /^(?:base attack bonus|bab)$/i,
  )) {
    const text = document.createElement("span");
    text.className = "override-text";
    text.title = `Overridden by ${archetypeName}`;
    text.textContent = formatBAB(computeBAB(level, progression));
    cell.replaceChildren(text);
  }
}

/** The levels at which the table lists each base feature. */
export function tableLevels(
  root: ParentNode,
  baseNames: ReadonlyMap<string, string>,
): Map<string, number[]> {
  const levels = new Map<string, number[]>();
  for (const { level, cell } of specialCells(root)) {
    for (const { baseId = "" } of cellEntries(cell, baseNames)) {
      levels.set(baseId, [...(levels.get(baseId) ?? []), level]);
    }
  }
  return levels;
}

/** Rewrite the Special column. */
export function applyTableSwap<F extends RulesFeature>(
  root: ParentNode,
  plan: SwapPlan<F>,
  names: CellNames,
  baseNames: ReadonlyMap<string, string>,
): void {
  for (const { level, cell } of specialCells(root)) {
    swapCell(cell, level, plan, names, baseNames);
  }
}
